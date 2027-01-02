import { ground, road, random } from "./world.mjs?v=1";
export function landscape(T, scene, high, seed) {
  const rnd = random(seed),
    color = new T.Color(),
    dummy = new T.Object3D();
  const frost = new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.98 });
  const bark = new T.MeshStandardMaterial({ roughness: 0.9 });
  const cone = new T.ConeGeometry(1, 1, high ? 8 : 5),
    box = new T.BoxGeometry(),
    stone = new T.DodecahedronGeometry(0.9);
  // A strip follows the generated road and its shoulders, even at the lowest LOD.
  const verts = [],
    colors = [],
    indices = [];
  const columns = [
    -410, -320, -260, -220, -195, -165, -140, -118, -98, -82, -68, -56, -45, -37, -30, -24, -19, -15, -12, -9,
    -7, -6, -5, -4, -2, -0.2, 0, 0.2, 2, 4, 5, 6, 7, 9, 12, 15, 19, 24, 30, 37, 45, 56, 68, 82, 98, 118, 140,
    165, 195, 220, 260, 320, 410,
  ];
  const spacing = high ? 2.5 : 5;
  for (let z = -380; z <= 380; z += spacing) {
    for (let i = 0; i < columns.length; i++) {
      const offset = columns[i],
        x = road(z) + offset,
        d = Math.abs(offset);
      const ring = Math.max(0, Math.hypot(x, z) - 222);
      const height = ground(x, z) + ring * (0.29 + 0.255 * Math.sin(x * 0.029 + z * 0.036) + rnd() * 0.22);
      verts.push(x, height, z);
      const n = verts.length / 3 - 1;
      const shade = 0.92 + rnd() * 0.08;
      const col =
        d === 0 && Math.abs(z % 15) < 8
          ? 0xffdb87
          : d <= 5
            ? d === 4 || d === 2
              ? 0x495967
              : 0x596a79
            : d === 6
              ? 0x98a8ab
              : ring > 0 && height < 63
                ? 0x667c8a
                : d >= 19 && Math.sin(0.12 * x + z * 0.16) > 0.72
                  ? 0xb4c5c8
                  : 0xd7e4ee;
      colors.push(...color.set(col).multiplyScalar(shade).toArray());
      if (z > -380 && i) {
        const up = n - columns.length;
        indices.push(up - 1, n - 1, n, up - 1, n, up);
      }
    }
  }
  // A tileable grain map supplies local contrast as the camera approaches the ground.
  const grain = document.createElement("canvas");
  grain.width = grain.height = 256;
  const paint = grain.getContext("2d"),
    pixels = paint.createImageData(256, 256);
  const textureRandom = random(17);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const value = 217 + textureRandom() * 38;
    pixels.data.set([value, value, value, 255], i);
  }
  paint.putImageData(pixels, 0, 0);
  const tex = new T.CanvasTexture(grain);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.anisotropy = high ? 8 : 2;
  frost.map = tex;
  const uv = [];
  for (let i = 0; i < verts.length; i += 3) uv.push(verts[i] / 13, verts[i + 2] / 13);
  const geo = new T.BufferGeometry();
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const land = new T.Mesh(geo, frost);
  land.receiveShadow = true;
  scene.add(land);
  function instances(g, items, cast = false) {
    if (!items.length) return;
    const m = new T.InstancedMesh(g, bark, items.length);
    items.forEach(([x, y, z, w, h, d, c, r], i) => {
      dummy.position.set(x, y, z);
      dummy.scale.set(w, h, d);
      dummy.rotation.set(0, r || 0, 0);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      m.setColorAt(i, color.set(c));
    });
    m.castShadow = high && cast;
    m.receiveShadow = true;
    m.computeBoundingSphere();
    scene.add(m);
    return m;
  }
  const chunks = [],
    poles = [],
    rocks = [];
  for (let row = -3; row < 3; row++)
    for (let col = -3; col < 3; col++) {
      const foliage = [],
        far = [],
        trunks = [];
      for (let i = 0; i < (high ? 155 : 79); i++) {
        const x = (col + rnd()) * 96,
          z = (row + rnd()) * 96,
          y = ground(x, z),
          a = Math.abs(x - road(z));
        if (a < 12 || (a < 55 && Math.abs(z - Math.round(z / 112) * 112) < 33)) continue;
        const h = 3 + Math.pow(rnd(), 1.6) * 15,
          w = h * (0.13 + rnd() * 0.08),
          r = rnd() * 6;
        const tint = [0x1e3c40, 0x345253, 0x284644][i % 3];
        if (i % 10 === 0) {
          rocks.push([x, y, z, w, w * 0.82, w * 1.42, 0x657985, r]);
          continue;
        }
        trunks.push([x, y + h * 0.17, z, 0.38, h * 0.47, 0.38, 0x504438]);
        for (let m = 0; m < 3; m++) {
          const scale = w * (1 - m * 0.2);
          foliage.push([x, y + h * (0.36 + 0.21 * m), z, scale, h * 0.49, scale, tint, r]);
          if (m > 0)
            foliage.push([
              x,
              y + h * (0.435 + 0.21 * m),
              z,
              scale * 0.82,
              h * 0.43,
              scale * 0.82,
              0xc6d7df,
              r,
            ]);
        }
        far.push([x, y + h * 0.44, z, w, h, w, tint, r]);
      }
      if (far.length)
        chunks.push({
          x: (col + 0.5) * 96,
          z: (row + 0.5) * 96,
          near: instances(cone, foliage, true),
          base: instances(box, trunks),
          far: instances(cone, far),
        });
    }
  instances(stone, rocks);
  for (let z = -215; z <= 215; z += 13)
    for (const side of [-1, 1]) {
      const x = road(z) + side * 7.2,
        y = ground(x, z);
      poles.push([x, y + 0.48, z, 0.2, 1.3, 0.2, 0x52616a], [x, y + 1, z, 0.22, 0.24, 0.22, 0xff8b29]);
    }
  for (let i = -5; i < 6; i++) {
    const z = i * 39,
      x = road(z) + 10,
      y = ground(x, z);
    poles.push([x, y + 4, z, 0.22, 9, 0.22, 0x41444a], [x, y + 7, z, 3.6, 0.18, 0.22, 0x41444a]);
    if (i === 5) break;
    const next = road(z + 39) + 10;
    for (const off of [-1.38, 1.38]) {
      const pts = [];
      for (let j = 0; j <= 10; j++) {
        const f = j * 0.1;
        pts.push(
          new T.Vector3(
            x + (next - x) * f + off,
            y + 7 + 0.1 + (ground(next, z + 39) - y) * f - 6 * f * (1 - f),
            z + f * 39,
          ),
        );
      }
      scene.add(
        new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: 0x354552 })),
      );
    }
  }
  instances(box, poles, true);
  // Painted sky dome and translucent, depth-tested layers of valley mist.
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d"),
    grad = ctx.createLinearGradient(0, 0, 0, 270);
  for (const [s, c] of [
    [0, "#143058"],
    [0.55, "#3d7495"],
    [0.8, "#90b0bd"],
    [0.93, "#fcd3a1"],
    [1, "#bbcbd5"],
  ])
    grad.addColorStop(s, c);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 1000; i++) {
    ctx.fillStyle = i % 3 ? "rgba(255,244,228,.06)" : "rgba(255,255,255,.04)";
    ctx.beginPath();
    ctx.ellipse(rnd() * 1024, 90 + rnd() * 154, rnd() * 70, 1 + rnd() * 5, -0.05, 0, Math.PI * 2);
    ctx.fill();
  }
  const skyTexture = new T.CanvasTexture(canvas);
  skyTexture.colorSpace = T.SRGBColorSpace;
  const sky = new T.Mesh(
    new T.SphereGeometry(620, 48, 24),
    new T.MeshBasicMaterial({ map: skyTexture, side: T.BackSide, depthWrite: false, fog: false }),
  );
  sky.renderOrder = -9;
  scene.add(sky);
  const mist = document.createElement("canvas");
  mist.width = mist.height = 128;
  const pen = mist.getContext("2d"),
    fade = pen.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, "#ffffff");
  fade.addColorStop(0.48, "#ffffff60");
  fade.addColorStop(1, "#ffffff00");
  pen.fillStyle = fade;
  pen.fillRect(0, 0, 128, 128);
  const haze = new T.CanvasTexture(mist);
  const fogMat = new T.SpriteMaterial({ map: haze, transparent: true, depthWrite: false, fog: false });
  if (high)
    for (let i = 0; i < 48; i++) {
      const p = new T.Sprite(fogMat);
      p.position.set((rnd() - 0.5) * 520, rnd() * 32, (rnd() - 0.5) * 520);
      p.scale.set(130, 36, 1);
      scene.add(p);
    }
  const halo = new T.Sprite(
    new T.SpriteMaterial({
      map: haze,
      color: 0xffdf99,
      depthWrite: false,
      transparent: true,
      fog: false,
      blending: T.AdditiveBlending,
    }),
  );
  halo.scale.setScalar(265);
  scene.add(halo);
  const sun = new T.DirectionalLight(0xffdbb6, 2.3),
    fill = new T.HemisphereLight(0xc7e3ff, 0x8094ac, 1);
  scene.add(sun, sun.target, fill);
  sun.castShadow = high;
  sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, { left: -67, right: 67, top: 67, bottom: -67, near: 1, far: 350 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.08;
  scene.fog = new T.FogExp2(0xbacbdb, 0.0036);
  const flakes = new Float32Array((high ? 1400 : 400) * 3);
  for (let i = 0; i < flakes.length; i++) flakes[i] = (rnd() - 0.5) * 64;
  const snowg = new T.BufferGeometry();
  snowg.setAttribute("position", new T.BufferAttribute(flakes, 3));
  const snow = new T.Points(
    snowg,
    new T.PointsMaterial({ color: 0xffffff, transparent: true, size: 0.079, depthWrite: false }),
  );
  snow.frustumCulled = false;
  scene.add(snow);
  return (cam, w, elapsed) => {
    const { light, wind, storm, hour } = w.sky;
    sky.position.copy(cam.position);
    sky.material.color.setScalar(0.044 + 0.86 * light);
    scene.fog.density = 0.00245 + 0.003 * storm;
    scene.fog.color.set(0xbacbdb).multiplyScalar(0.05 + light * 0.91);
    fogMat.opacity = 0.035 + 0.13 * storm;
    fogMat.color.copy(scene.fog.color);
    const dir = new T.Vector3(
      Math.cos(((hour - 6) * Math.PI) / 12) * 0.85,
      Math.max(0.17, Math.sin(((hour - 6) * Math.PI) / 12)) * 0.72,
      -0.84,
    ).normalize();
    sun.position.copy(cam.position).addScaledVector(dir, 160);
    sun.target.position.copy(cam.position);
    sun.intensity = light * (2.46 - storm * 0.72);
    fill.intensity = 0.26 + light * 1.21;
    halo.position.copy(cam.position).addScaledVector(dir, 385);
    halo.material.opacity = 0.86 * light;
    for (const c of chunks) {
      const near = Math.hypot(cam.position.x - c.x, cam.position.z - c.z) < (high ? 165 : 112);
      c.base.visible = c.near.visible = near;
      c.far.visible = !near;
    }
    snow.position.copy(cam.position);
    snow.material.opacity = storm * 0.83;
    for (let i = 0; i < flakes.length; i += 3) {
      flakes[i] = ((flakes[i] + 96 + elapsed * wind) % 64) - 32;
      flakes[i + 1] = ((flakes[i + 1] + 96 - elapsed * 6) % 64) - 32;
    }
    snowg.attributes.position.needsUpdate = true;
  };
}
