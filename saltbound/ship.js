// The Red Finch. Canvas patterns follow the sail UVs as the cloth flexes.
function sailcloth(marked) {
  const map = canvasMap(768, 576, (c, w, h) => {
    c.fillStyle = marked ? "#a42131" : "#882131";
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 12; i++) {
      const x = i * 64,
        g = c.createLinearGradient(x, 0, x + 64, 0);
      g.addColorStop(0, "#1303165e");
      g.addColorStop(0.42, "#ff86320e");
      g.addColorStop(1, "#3b111421");
      c.fillStyle = g;
      c.fillRect(x, 0, 64, h);
      c.fillStyle = "#ffcb8055";
      c.fillRect(x + 2, 0, 1, h);
    }
    c.strokeStyle = "#ffc478";
    c.lineWidth = 4;
    c.strokeRect(10, 8, w - 20, h - 16);
    c.lineWidth = 1.5;
    c.strokeRect(18, 16, w - 36, h - 32);
    c.save();
    c.translate(w / 2, h / 2);
    c.fillStyle = "#ffdc8f";
    if (marked) {
      // A sunburst behind a diving finch.
      for (const [r, b] of [
        [139, 5],
        [149, 2],
        [112, 1],
      ]) {
        c.beginPath();
        c.arc(0, 0, r, 0, PI * 2);
        c.lineWidth = b;
        c.stroke();
      }
      for (let i = 0; i < 48; i++) {
        c.rotate(PI / 24);
        c.beginPath();
        c.moveTo(-4, 155);
        c.lineTo(0, i % 6 ? 169 : 224);
        c.lineTo(4, 155);
        c.fill();
      }
      for (let side of [-1, 1]) {
        c.save();
        c.scale(side, 1);
        c.beginPath();
        c.moveTo(0, -12);
        c.quadraticCurveTo(26, -58, 120, -85);
        c.lineTo(80, -49);
        c.lineTo(110, -54);
        c.lineTo(59, -20);
        c.lineTo(91, -26);
        c.lineTo(21, 13);
        c.lineTo(48, 89);
        c.lineTo(0, 47);
        c.fill();
        c.restore();
      }
      c.beginPath();
      c.arc(0, -18, 17, 0, PI * 2);
      c.fill();
    } else {
      for (let k = -5; k <= 5; k++) {
        c.beginPath();
        c.moveTo(k * 60, 492 - 288);
        c.lineTo(k * 60 + 9, 226);
        c.lineTo(k * 60, 247);
        c.lineTo(k * 60 - 9, 226);
        c.fill();
      }
    }
    c.restore();
    for (let i = 0; i < 20000; i++) {
      c.fillStyle = rand() > 0.5 ? "#ffeead20" : "#1c061827";
      c.fillRect(rand() * w, rand() * h, 1 + rand() * 1.5, rand() * 6);
    }
  });
  const cloth = new T.MeshStandardMaterial({
    map,
    side: T.DoubleSide,
    roughness: 1,
    emissiveMap: map,
    emissive: 0x953323,
  });
  cloth.onBeforeCompile = (shader) => {
    shader.uniforms.breeze = clock;
    shader.vertexShader =
      "uniform float breeze;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
 vec3 transformed=position;
 transformed.z+=sin(uv.x*12.+breeze*1.6+position.y)*.14*sin(uv.y*3.14159);
 transformed.y+=.064*sin(uv.x*16.+breeze*2.)*(1.-uv.y);`,
      );
  };
  return cloth;
}
const insignia = sailcloth(true),
  plain = sailcloth(false);
function canvasSail(parent, z, base, h, w, material) {
  const geo = new T.PlaneGeometry(1, 1, 32, 14),
    pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * 2,
      t = pos.getY(i) + 0.5;
    pos.setXYZ(
      i,
      x * w * (1 - 0.13 * t + 0.08 * sin(t * PI)),
      base + h * t - (1 - t) * 0.38 * x * x,
      z -
        0.05 -
        (1 - 0.56 * x * x) * sin(t * PI) * w * 0.38 +
        0.05 * sin(x * 32) * sin(t * PI),
    );
  }
  geo.computeVertexNormals();
  const mesh = shape(parent, geo, material, 0, 0, 0);
  mesh.castShadow = mesh.receiveShadow = true;
}
function vessel() {
  const root = group(scene),
    hull = group(root);
  // Hull stations, from the stem to the transom. Strakes follow the sheer.
  const stations = [
    [-6.2, 0.07, 2.94],
    [-5.7, 1, 2.4],
    [-4.65, 1.72, 2.1],
    [-3, 2.15, 1.97],
    [-1, 2.33, 1.91],
    [1.65, 2.34, 2.03],
    [3.15, 2.23, 2.48],
    [4.4, 2.07, 2.89],
    [5.25, 1.85, 3.02],
  ];
  const edge = ([z, r, h], s, f) => [
    s * r * (1 - 0.47 * f * f),
    h - (h + 1.5) * f,
    z,
  ];
  for (let j = 1; j < stations.length; j++) {
    let a = stations[j - 1],
      b = stations[j];
    surface(
      hull,
      0x995f38,
      [edge(a, -1, 0), edge(a, 1, 0), edge(b, -1, 0), edge(b, 1, 0)],
      [0, 2, 1, 2, 3, 1],
    );
    for (const s of [-1, 1]) {
      for (let k = 0; k < 12; k++) {
        const t = k / 12,
          u = (k + 1) / 12;
        const geo = new T.PlaneGeometry();
        const corners = [
          edge(a, s, t),
          edge(b, s, t),
          edge(a, s, u),
          edge(b, s, u),
        ];
        corners.forEach((v, n) => {
          geo.attributes.position.setXYZ(n, ...v);
          geo.attributes.uv.setXY(n, (v[2] + 6) * 0.13, v[1] * 0.19);
        });
        geo.computeVertexNormals();
        shape(hull, geo, k === 1 || k === 2 || k > 7 ? ink : timber, 0, 0, 0);
        if (k < 9)
          beam(
            hull,
            k === 0 || k === 3 ? gold : k === 6 ? wood : ink,
            corners[0],
            corners[1],
            k % 3 ? 0.017 : 0.081,
          );
      }
      const rail = (station, h) => {
        const v = edge(station, s, 0);
        v[1] += h;
        return v;
      };
      for (let h of [0.24, 0.53])
        beam(hull, h > 0.5 ? gold : wood, rail(a, h), rail(b, h), 0.05);
      for (let f of [0, 0.5]) {
        const u = new T.Vector3(...edge(a, s, 0)).lerp(
          new T.Vector3(...edge(b, s, 0)),
          f,
        );
        shape(hull, pole, wood, u.x, u.y + 0.27, u.z, 0.066, 0.56, 0.066);
      }
      if (j > 2)
        shape(hull, ball, glow, ...edge(a, s, 0.161), 0.072, 0.105, 0.112);
    }
  }
  shape(hull, cube, wood, 0, 1.01, 5.21, 3.74, 4.01, 0.19);
  for (let y of [0.4, 1.17, 2.45, 3.05])
    shape(hull, cube, gold, 0, y, 5.35, 3.85, 0.082, 0.12);
  for (let j = -3; j <= 3; j++) {
    shape(hull, cube, ink, j * 0.5, 1.86, 5.34, 0.51, 1.06, 0.16);
    for (let y of [1.64, 2.05])
      for (let x of [-0.106, 0.106])
        shape(hull, cube, glow, j * 0.5 + x, y, 5.44, 0.17, 0.348, 0.04);
  }
  for (let s of [-1, 1]) {
    for (let i = 0; i <= 6; i++) {
      const x = s * (1.68 - i * 0.059);
      shape(
        hull,
        ball,
        gold,
        x,
        2.65 + 0.12 * sin(i * 0.5),
        5.38,
        0.085,
        0.09,
        0.065,
      );
    }
    beam(hull, ink, [s * 1.72, 2.86, 5.06], [s * 1.72, 4.23, 5.06], 0.056);
    shape(hull, pole, glow, s * 1.72, 4, 5.06, 0.16, 0.47, 0.16);
    for (let y of [3.77, 4.23])
      shape(hull, pole, gold, s * 1.72, y, 5.06, 0.208, 0.066, 0.208);
    ember(root, s * 1.72, 4, 5.16, 1.92);
  }
  ember(root, 0, 1.95, 5.56, 5, 0xff8b24, 0.46);
  // Bow, jib and standing rigging
  beam(hull, wood, [0, 2, -4], [0, 4.35, -9.2], 0.135);
  beam(hull, ink, [0, 4.35, -9.2], [0, 12.75, -0.55], 0.034);
  beam(hull, ink, [0, 4.35, -9.2], [0, 0.46, -5.8], 0.04);
  surface(
    hull,
    0xeee0be,
    [
      [0, 4.36, -8.87],
      [0, 11.75, -1.17],
      [0, 3.56, -3.6],
      [0, 5.12, -4],
    ],
    [0, 1, 3, 0, 3, 2, 3, 1, 2],
  );
  for (const [z, h] of [
    [-0.55, 13.25],
    [3.58, 8.84],
  ]) {
    shape(hull, pole, wood, 0, h / 2 + 1, z, 0.138, h - 1, 0.138);
    for (const y of [h - 1.32, h - 1, h])
      shape(hull, pole, gold, 0, y, z, 0.19, 0.11, 0.19);
    shape(hull, pole, ink, 0, h - 1.37, z, 0.58, 0.39, 0.58);
    for (let s of [-1, 1]) {
      for (let i = 0; i < 4; i++)
        beam(
          hull,
          ink,
          [s * 0.1, h - 1.1, z],
          [s * 2.06, 2.45, z + 0.62 + i * 0.39],
          0.021,
        );
      for (let i = 2; i <= 17; i++) {
        const f = i / 18,
          xx = s * (0.1 + 1.96 * f),
          yy = (h - 1.1) * (1 - f) + 2.45 * f;
        beam(hull, ink, [xx, yy, z + 0.62 * f], [xx, yy, z + 1.81 * f], 0.017);
      }
    }
  }
  for (let [z, base, h, w, mat] of [
    [-0.55, 3.59, 4.94, 3.76, insignia],
    [-0.55, 8.87, 2.87, 2.91, plain],
    [3.58, 4.35, 2.82, 2.0, plain],
  ]) {
    const r = w * 0.905;
    beam(hull, wood, [-r, base + h, z], [r, base + h, z], 0.082);
    for (let s of [-1, 1]) {
      beam(hull, ink, [s * r, base + h, z], [0, base + h + 1.27, z], 0.026);
      beam(
        hull,
        ink,
        [s * w, base - 0.32, z],
        [s * 1.96, 2.36, z + 1.96],
        0.026,
      );
      shape(hull, ball, gold, s * r, base + h, z, 0.103, 0.103, 0.103);
    }
    canvasSail(root, z, base, h, w, mat);
  }
  batch(hull);
  const flag = new T.PlaneGeometry(1, 1, 16, 2);
  const m = shape(root, flag, ink, 0, 13.13, -0.55);
  m.frustumCulled = false;
  root.flag = flag;
  return root;
}
const ship = vessel();
function flutter(g) {
  const f = g.flag,
    attr = f.attributes.position;
  for (let j = 0; j < attr.count; j++) {
    const u = f.attributes.uv.getX(j),
      v = f.attributes.uv.getY(j);
    attr.setXYZ(
      j,
      u * (3.46 - 0.81 * (1 - abs(v * 2 - 1))),
      v * 1.23 - 0.98 + 0.29 * u * sin(clock.value * 3.4 - u * 5),
      u * (0.66 + 0.53 * sin(u * 9 - clock.value * 4)),
    );
  }
  attr.needsUpdate = true;
  f.computeVertexNormals();
}
// Spectral ships share geometry with the flagship.
const spectral = new T.MeshBasicMaterial({
  color: 0x67ffce,
  transparent: true,
  opacity: 0.19,
  depthWrite: false,
  side: T.DoubleSide,
});
const ghosts = [0, 1].map(() => {
  const g = ship.clone();
  g.flag = g.children.find((o) => o.geometry === ship.flag).geometry;
  g.traverse((m) => {
    if (m.isMesh) m.material = spectral;
  });
  ember(g, 0, 3, 0, 18, 0x39f6d0, 0.55);
  return put(scene, g);
});
