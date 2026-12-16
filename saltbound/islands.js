// A slightly uneven strand with an uninterrupted walkable path around the interior.
const sand = new T.MeshStandardMaterial({
  map: texture("coast_sand_01"),
  color: new T.Color(1.34, 1.22, 1.02),
  vertexColors: true,
});
const stone = new T.MeshStandardMaterial({
  map: texture("mossy_rock"),
  color: 0x98847e,
  flatShading: true,
});
const masonry = new T.MeshStandardMaterial({
  map: texture("castle_brick_01"),
  color: 0xc8a487,
});
const basalt = new T.IcosahedronGeometry(1, 1);
const green = [0x144733, 0x4b782f, 0x679334, 0x1a5c33];
function beach(i, u, v) {
  const a = atan2(u, v),
    r = hypot(u, v);
  return (
    1.92 +
    0.12 * sin(u * 0.5) * cos(v * 0.32) +
    0.13 * sin(u + v * 0.86) -
    max(0, r - i.r + 4 + 0.84 * sin(a * 5) + 0.65 * sin(a * 7)) * 0.5
  );
}
function strand(i) {
  const pos = [],
    uv = [],
    colors = [],
    indices = [];
  for (let j = 0; j <= 28; j++) {
    for (let k = 0; k <= 100; k++) {
      const a = (k * PI) / 50,
        d = (j * (i.r + 8)) / 28,
        u = d * sin(a),
        v = d * cos(a),
        h = beach(i, u, v);
      pos.push(u, h, v);
      uv.push(u * 0.096, v * 0.096);
      const tint = new T.Color(0xb99f6d).lerp(
        new T.Color(0xffedde),
        min(1, max(0, h - 0.38)),
      );
      if (d < i.r * 0.46 + sin(a * 6)) tint.multiplyScalar(0.62);
      colors.push(tint.r, tint.g, tint.b);
      let n = pos.length / 3 - 1;
      if (k && j) indices.push(n - 102, n - 1, n, n - 102, n, n - 101);
    }
  }
  const g = new T.BufferGeometry();
  for (const [key, data, n] of [
    ["position", pos, 3],
    ["uv", uv, 2],
    ["color", colors, 3],
  ])
    g.setAttribute(key, new T.Float32BufferAttribute(data, n));
  g.setIndex(indices);
  g.computeVertexNormals();
  const beachMesh = shape(scene, g, sand, i.x, 0, i.z);
  beachMesh.receiveShadow = true;
}
function palm(root, u, y, v) {
  const tree = group(root, u, y - 0.45, v);
  tree.rotation.y = rand() * 6.28;
  tree.scale.setScalar(0.65 + rand() * 0.65);
  const stem = (n) => [n * n * 0.014, n * 0.77, 0];
  for (let j = 0; j < 11; j++)
    beam(
      tree,
      j % 2 ? 0x5e3c2b : 0x835538,
      stem(j),
      stem(j + 1.07),
      0.33 - j * 0.016,
    );
  const leaves = group(tree, ...stem(11));
  for (let k = 0; k < 12; k++) {
    const pts = [],
      faces = [];
    const frond = (t, side) => [
      5.3 * t,
      1.52 * sin(t * PI) - t * t * 1.84 - abs(side) * sin(t * PI) * 0.42,
      side * sin(PI * t) * 0.73,
    ];
    for (let j = 0; j < 11; j++) {
      const t = j / 11,
        next = t + 1 / 11;
      for (let s of [-1, 1]) {
        const n = pts.length;
        pts.push(
          frond(t, 0),
          frond(next, 0),
          frond(t + 0.025, s),
          frond(next + 0.006, s * 0.89),
        );
        faces.push(n, n + 1, n + 2, n + 1, n + 2, n + 3);
      }
    }
    const leaf = surface(leaves, green[k % 4], pts, faces);
    leaf.rotation.order = "YXZ";
    leaf.rotation.y = k * 2.4;
    leaf.rotation.z = (k % 3) * 0.36 - 0.1;
  }
  for (let s of [-1, 1])
    shape(leaves, rock, wood, s * 0.26, -0.36, 0.11, 0.31, 0.37, 0.31);
}
function brush(root, u, y, v, r) {
  const pts = [],
    faces = [];
  for (let j = 0; j < 18; j++) {
    const a = j * 2.4,
      d = r * (0.23 + rand() * 0.77),
      h = r * (0.3 + rand()),
      n = pts.length;
    pts.push(
      [0, 0, 0],
      [
        d * sin(a) * 0.55 + 0.18 * r * cos(a),
        h * 0.73,
        d * cos(a) * 0.55 - 0.18 * r * sin(a),
      ],
      [d * sin(a), h, d * cos(a)],
      [
        d * sin(a) * 0.55 - 0.18 * r * cos(a),
        h * 0.73,
        d * cos(a) * 0.55 + 0.18 * r * sin(a),
      ],
    );
    faces.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  surface(root, green[Math.floor(rand() * 4)], pts, faces).position.set(
    u,
    y,
    v,
  );
}
function tower(root, x, z, h, light) {
  const o = group(root, x, 1.3, z);
  for (let j = 0; j < 4; j++)
    shape(
      o,
      new T.CylinderGeometry(3.5 - j * 0.35, 3.85 - j * 0.35, h / 4, 14),
      masonry,
      0,
      (h * (j + 0.5)) / 4,
      0,
    );
  shape(o, pole, ink, 0, h, 0, 3.55, 0.72, 3.55);
  for (let j = 0; j < 12; j++) {
    const a = (j * PI) / 6;
    shape(
      o,
      cube,
      masonry,
      3.05 * sin(a),
      h + 0.7,
      3.05 * cos(a),
      1.05,
      1.2,
      0.8,
    ).rotation.y = a;
    if (light)
      shape(
        o,
        pole,
        ink,
        1.85 * sin(a),
        h + 2.3,
        1.85 * cos(a),
        0.09,
        3.9,
        0.09,
      );
  }
  if (light) {
    shape(o, pole, glow, 0, h + 2.3, 0, 1.72, 3.55, 1.72);
    shape(o, new T.ConeGeometry(3, 4.1, 12), red, 0, h + 6, 0);
  } else {
    shape(o, pole, wood, 0, h + 3, 0, 0.11, 7, 0.11);
    surface(
      o,
      red,
      [
        [0, h + 6, 0],
        [0, h + 4, 0],
        [4, h + 5, 1],
      ],
      [0, 1, 2],
    );
  }
}
function landmark(root, k) {
  if (k === 0) {
    for (let j = 0; j < 13; j++) {
      const a = (j * PI) / 12;
      const o = shape(
        root,
        basalt,
        stone,
        6 * cos(a),
        4.2 + 11 * sin(a),
        0,
        2.9 + rand(),
        3.5 + rand(),
        3.4,
      );
      o.rotation.z = a;
      if (j > 2 && j < 11)
        brush(root, o.position.x, o.position.y + 2.56, 0, 1.8);
    }
  } else if (k === 1) tower(root, 0, 0, 18, true);
  else if (k === 2) {
    for (let j = -2; j <= 2; j++) {
      const h = 21 - abs(j) * 5;
      shape(root, basalt, stone, j * 2.66, 3, 0, 2.6, h, 4).rotation.z =
        -j * 0.12;
    }
    for (let j = 0; j < 4; j++)
      shape(root, pole, masonry, -5 + j * 3.35, 3, 5, 1, 7 + rand() * 6, 1);
  } else {
    for (let s of [-1, 1]) tower(root, s * 5, 1, 14, false);
    tower(root, 0, -4, 21, true);
    shape(root, cube, masonry, 0, 5.5, 0, 10, 9, 6);
    shape(root, cube, ink, 0, 4, 3.1, 3.5, 6, 0.32);
  }
}
function cache(i, k) {
  const u = sin(i.angle) * i.r * 0.61,
    v = cos(i.angle) * i.r * 0.61;
  i.tx = i.x + u;
  i.tz = i.z + v;
  const h = beach(i, u, v);
  i.box = group(scene, i.tx, h, i.tz);
  i.box.rotation.y = i.angle + PI / 2;
  const o = i.box;
  o.scale.setScalar(k === 3 ? 1.65 : 1.12);
  shape(o, cube, timber, 0, 0.45, 0, 1.65, 0.92, 1);
  shape(o, pole, wood, 0, 0.88, 0, 0.54, 1.62, 0.54).rotation.z = PI / 2;
  for (let x of [-0.64, 0.64]) {
    shape(o, cube, gold, x, 0.67, 0, 0.13, 1.32, 1.08);
    for (let y of [0.26, 0.58, 1.03])
      shape(o, ball, ink, x, y, 0.55, 0.035, 0.035, 0.035);
  }
  for (let y of [0.09, 0.81]) shape(o, cube, gold, 0, y, 0, 1.73, 0.095, 1.1);
  shape(o, cube, glow, 0, 0.74, 0.55, 0.32, 0.39, 0.14);
  shape(o, ball, ink, 0, 0.79, 0.65, 0.055, 0.066, 0.04);
  batch(o);
  i.beacon = group(scene, i.tx, h, i.tz);
  ember(i.beacon, 0, 1.6, 0, 4.2);
  ember(i.beacon, 0, 3, 0, 2.6);
  shape(
    i.beacon,
    pole,
    new T.MeshBasicMaterial({
      color: 0xffbc50,
      blending: T.AdditiveBlending,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
    }),
    0,
    10,
    0,
    0.25,
    20,
    0.25,
  );
  i.gem = shape(
    i.beacon,
    new T.OctahedronGeometry(0.38),
    glow,
    0,
    3,
    0,
    1,
    1.64,
    1,
  );
}
function land(i, k) {
  strand(i);
  const root = group(scene, i.x, 0, i.z);
  for (let j = 0; j < 23; j++) {
    const a = j * 2.4,
      d = 3 + rand() * 5;
    shape(
      root,
      basalt,
      stone,
      sin(a) * d,
      2,
      cos(a) * d,
      1.5 + rand() * 2,
      1 + rand() * 4,
      1.55 + rand(),
    );
  }
  landmark(root, k);
  for (let j = 0; j < 18; j++) {
    const a = j * 2.4,
      d = i.r * (0.32 + rand() * 0.21);
    const u = sin(a) * d,
      v = cos(a) * d;
    if (abs(sin((a - i.angle) / 2)) < 0.21) continue;
    palm(root, u, beach(i, u, v), v);
  }
  for (let j = 0; j < 154; j++) {
    const a = j * 2.4,
      d = j < 90 ? i.r * (0.24 + rand() * 0.28) : i.r * (0.86 + rand() * 0.18);
    const u = sin(a) * d,
      v = cos(a) * d,
      h = beach(i, u, v);
    if (h > 1 && j < 90) brush(root, u, h - 0.22, v, rand() * 1.65 + 0.68);
    else {
      const r = 0.11 + rand() ** 3 * 1.65;
      shape(root, rock, stone, u, h - 0.07, v, r, r * 0.67, r * 0.7);
    }
  }
  batch(root);
  // Clip vegetation and rocks directly in front of the chase camera.
  for (const m of root.children) {
    m.material = m.material.clone();
    m.material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <clipping_planes_fragment>",
        "#include <clipping_planes_fragment>\nif(gl_FragCoord.w>0.244)discard;",
      );
    };
  }
  if (k === 1 || k === 3)
    ember(root, 0, k === 1 ? 22 : 25, k === 1 ? 0 : -4, 21);
  i.land = root;
  cache(i, k);
}
// Bake one island at a time. Keep the sandy strand visible from the horizon.
islands.forEach(land);
const birds = Array.from({ length: 13 }, (_, j) => {
  const o = group(scene);
  for (let s of [-1, 1])
    surface(
      o,
      0x35252a,
      [
        [0, 0, 0.21],
        [s * 0.44, 0.16, -0.2],
        [s * 1, 0, 0.06],
        [0, 0, -0.08],
        [s * 0.42, 0.12, 0.08],
      ],
      [0, 1, 3, 0, 4, 1, 4, 1, 2],
    );
  return o;
});
function life(t) {
  birds.forEach((o, j) => {
    const i = islands[j % 4],
      a = t * 0.24 + j * 1.62,
      r = 14 + j;
    o.position.set(
      i.x + r * cos(a),
      16 + j * 0.65 + sin(a * 3),
      i.z + r * sin(a),
    );
    o.rotation.y = -a;
    o.rotation.z = 0.28;
    o.children.forEach(
      (w, n) => (w.rotation.z = (n ? 1 : -1) * sin(t * 5 + j) * 0.27),
    );
  });
  islands.forEach((i) => {
    i.gem.position.y = 3 + sin(t * 1.8) * 0.22;
    i.gem.rotation.y = t;
  });
}
// Separate hip and shoulder joints let the captain plant each boot as the ground changes.
const captain = group(scene),
  coat = group(captain, 0, 0.95, 0);
const leather = 0x402821,
  felt = 0x161321;
shape(
  coat,
  new T.CylinderGeometry(0.34, 0.235, 0.61, 12),
  red,
  0,
  0.33,
  0,
  1,
  0.96,
  0.74,
);
shape(coat, ball, red, 0, 0.51, 0, 0.383, 0.18, 0.24);
shape(coat, pole, leather, 0, 0.057, 0, 0.293, 0.155, 0.226);
shape(coat, pole, gold, 0, 0.128, 0, 0.297, 0.021, 0.226);
shape(
  coat,
  new T.CylinderGeometry(0.248, 0.38, 0.52, 12),
  red,
  0,
  -0.248,
  0,
  1,
  1,
  0.84,
);
shape(coat, pole, gold, 0, -0.492, 0, 0.381, 0.043, 0.324);
shape(coat, cube, leather, 0, 0.35, 0.212, 0.093, 0.79, 0.046).rotation.z =
  -0.77;
shape(coat, cube, gold, 0, 0.33, 0.243, 0.124, 0.13, 0.028).rotation.z = -0.77;
shape(coat, cube, wood, -0.255, 0.005, 0.199, 0.22, 0.256, 0.141).rotation.z =
  -0.21;
shape(coat, cube, gold, -0.254, 0.033, 0.271, 0.041, 0.075, 0.035);
shape(coat, ball, 0xad5f3a, 0, 0.842, 0, 0.202, 0.259, 0.21);
shape(coat, ball, 0x321d1a, 0, 0.86, 0.082, 0.228, 0.267, 0.205);
shape(coat, ball, 0x301c14, 0, 0.648, -0.15, 0.18, 0.17, 0.119);
shape(coat, ball, ink, 0, 0.643, 0, 0.318, 0.124, 0.28);
for (const s of [-1, 1]) {
  shape(coat, ball, ink, s * 0.081, 0.852, -0.189, 0.023, 0.026, 0.022);
  shape(coat, ball, gold, s * 0.21, 0.76, -0.022, 0.03, 0.056, 0.03);
  shape(coat, ball, leather, 0.14 * s, 0.696, 0.188, 0.068, 0.212, 0.054);
}
shape(coat, ball, felt, 0, 1.065, 0, 0.324, 0.25, 0.34);
// Upturned tricorn with brass trim.
const hat = (a, r) => [
  sin(a) * r,
  1.005 + (1 + cos(a * 3)) * 0.106,
  cos(a) * r,
];
for (let j = 0; j < 30; j++) {
  const a = (j * PI) / 15,
    b = ((j + 1) * PI) / 15;
  const A = hat(a, 0.431 + 0.07 * cos(a * 3)),
    B = hat(b, 0.431 + 0.07 * cos(b * 3));
  surface(coat, felt, [[0, 0.95, 0], A, B], [0, 1, 2]);
  beam(coat, gold, A, B, 0.014);
}
for (let i = 0; i < 3; i++)
  shape(
    coat,
    ball,
    i === 1 ? red : cream,
    -0.34 - i * 0.046,
    1.25 + i * 0.038,
    0.103,
    0.074,
    0.208,
    0.041,
  ).rotation.z = 0.56 + i * 0.21;
batch(coat);
const legs = [],
  arms = [];
for (const s of [-1, 1]) {
  const leg = group(captain, 0.132 * s, 0.88, 0),
    arm = group(captain, 0.327 * s, 1.46, 0);
  shape(leg, ball, ink, 0, -0.221, 0, 0.136, 0.304, 0.128);
  shape(leg, pole, leather, 0, -0.592, 0, 0.115, 0.45, 0.121);
  shape(leg, pole, wood, 0, -0.444, 0, 0.139, 0.12, 0.14);
  shape(leg, ball, leather, 0, -0.778, -0.072, 0.129, 0.111, 0.216);
  shape(arm, ball, red, 0.045 * s, -0.151, 0, 0.127, 0.28, 0.14).rotation.z =
    s * 0.2;
  shape(arm, ball, gold, 0, 0.034, 0, 0.16, 0.062, 0.15);
  shape(
    arm,
    pole,
    leather,
    0.094 * s,
    -0.432,
    -0.05,
    0.089,
    0.27,
    0.089,
  ).rotation.x = 0.3;
  shape(
    arm,
    pole,
    gold,
    0.094 * s,
    -0.36,
    -0.031,
    0.11,
    0.057,
    0.11,
  ).rotation.x = 0.3;
  shape(arm, ball, leather, 0.094 * s, -0.588, -0.107, 0.092, 0.124, 0.103);
  batch(leg);
  batch(arm);
  legs.push(leg);
  arms.push(arm);
}
const shadow = shape(
  scene,
  new T.PlaneGeometry(1.69, 1.28),
  new T.MeshBasicMaterial({
    color: 0x130b12,
    map: flare,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  }),
  0,
  0,
  0,
);
shadow.rotation.x = -PI / 2;
let stride = 0;
function walk(dt) {
  const floor = beach(shore, x - shore.x, z - shore.z);
  stride += speed * dt * 2.36;
  const amount = abs(speed) / 7;
  captain.position.set(x, floor + 0.015, z);
  captain.rotation.y = heading;
  shadow.position.set(x, floor + 0.11, z);
  coat.position.y =
    0.95 + amount * abs(sin(stride)) * 0.071 + 0.011 * sin(t * 2);
  coat.rotation.y = amount * 0.11 * sin(stride);
  legs.forEach((leg, j) => {
    const step = sin(stride + j * PI) * amount;
    leg.rotation.x = step * 0.57;
    arms[j].rotation.x = -step * 0.59;
  });
}
const foamGeo = new T.BufferGeometry(),
  foamPos = new Float32Array(450);
foamGeo.setAttribute("position", new T.BufferAttribute(foamPos, 3));
const wake = new T.Points(
  foamGeo,
  new T.PointsMaterial({
    color: 0xecffff,
    transparent: true,
    opacity: 0.68,
    size: 0.27,
    map: flare,
    depthWrite: false,
  }),
);
scene.add(wake);
wake.frustumCulled = false;
const ring = shape(
  scene,
  new T.RingGeometry(0.96, 1, 90),
  new T.MeshBasicMaterial({
    color: 0x83fff2,
    side: T.DoubleSide,
    transparent: true,
  }),
  0,
  0,
  0,
);
ring.rotation.x = -PI / 2;
