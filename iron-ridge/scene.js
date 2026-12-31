import * as T from "../vendor/three.module.js";
import { clamp, height, zone, rng, edge } from "./battle.mjs?v=1";

T.ColorManagement.legacyMode = false;
const tau = Math.PI * 2,
  V = T.Vector3;
const cube = new T.BoxGeometry(),
  stone = new T.DodecahedronGeometry(1),
  pine = new T.ConeGeometry(1, 1, 7);
const barrel = new T.CylinderGeometry(1, 1, 1, 12),
  bevel = new T.CylinderGeometry(0.76, 1, 1, 8);
const flat = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const vec = new V(),
  matrix = new T.Matrix4(),
  rot = new T.Quaternion(),
  col = new T.Color();
// Batch static parts into one draw call per articulated section.
class Parts {
  positions = [];
  colors = [];
  put(g, x, y, z, w, h, d, c, rx = 0, ry = 0, rz = 0) {
    rot.setFromEuler(new T.Euler(rx, ry, rz, "YXZ"));
    matrix.compose(new V(x, y, z), rot, new V(w, h, d));
    col.set(c);
    const p = g.attributes.position,
      idx = g.index;
    for (let j = 0; j < (idx ? idx.count : p.count); j++) {
      vec.fromBufferAttribute(p, idx ? idx.getX(j) : j).applyMatrix4(matrix);
      this.positions.push(vec.x, vec.y, vec.z);
      this.colors.push(col.r, col.g, col.b);
    }
  }
  box(...args) {
    this.put(cube, ...args);
  }
  build(parent, shadows = true) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(this.positions, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(this.colors, 3));
    g.computeVertexNormals();
    const mesh = new T.Mesh(g, flat);
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
}
function tank(scene, u) {
  const root = new T.Group();
  scene.add(root);
  const hull = new Parts(),
    top = new Parts(),
    gun = new Parts();
  const paint = [0x77754e, 0x536963, 0x786554][u.type],
    steel = 0x353833,
    black = 0x202326;
  const accent = u.team === 1 ? 0xffbb32 : 0xe74a2e;
  const width = [1, 0.88, 1.1][u.type],
    len = [1, 0.9, 1.08][u.type];
  hull.box(0, 0.81, 0, 3.51, 1.12, 5.34, steel);
  hull.box(0, 1.41, 0.11, 4.2, 0.69, 5.54, paint);
  hull.box(0, 1.22, -2.82, 3.92, 0.59, 1.24, paint, -0.41);
  for (const s of [-1, 1]) {
    const x = s * 1.76;
    hull.box(x, 0.69, 0, 0.85, 1.16, 5.66, black);
    for (let j = -3; j <= 3; j++) {
      hull.put(barrel, s * 2.16, 0.64, 0.84 * j, 0.44, 0.15, 0.44, steel, 0, 0, Math.PI / 2);
      hull.put(barrel, s * 2.25, 0.64, 0.84 * j, 0.28, 0.08, 0.28, paint, 0, 0, Math.PI / 2);
      hull.put(barrel, s * 2.31, 0.64, 0.84 * j, 0.13, 0.07, 0.13, black, 0, 0, Math.PI / 2);
    }
    for (let j = -10; j <= 10; j++) {
      hull.box(x, 0.15, j * 0.266, 0.98, 0.14, 0.22, 0x383735);
      hull.box(x, 1.15, j * 0.266, 0.98, 0.14, 0.22, 0x353533);
    }
    for (const end of [-1, 1])
      for (let j = 0; j < 6; j++) {
        const a = (j * Math.PI) / 5;
        hull.box(
          x,
          0.65 + 0.52 * Math.cos(a),
          end * (2.66 + 0.52 * Math.sin(a)),
          0.98,
          0.14,
          0.25,
          0x292b2d,
          a * end,
        );
      }
    for (let j = -2; j <= 2; j++) {
      hull.box(s * 2.21, 1.32, j * 1.12, 0.19, 0.83, 1.06, paint, 0, 0, -s * 0.13);
      hull.box(s * 2.32, 1.39, j * 1.12, 0.055, 0.12, 0.69, steel);
    }
    hull.box(x, 1.63, -2.85, 0.6, 0.22, 0.18, 0xffefc5);
    hull.box(x, 1.42, 2.9, 0.43, 0.17, 0.1, 0xff5a21);
    hull.box(x, 1.8, 2.01, 0.55, 0.29, 1.22, steel);
    top.box(s * 1.42, 0.53, 0.02, 0.39, 0.74, 2.46, paint, 0, 0, s * 0.19);
    top.box(s * 1.62, 0.58, 0.42, 0.09, 0.65, 0.26, accent, 0.35);
    for (let k = 0; k < 4; k++)
      top.put(barrel, s * 1.53, 0.69, -0.98 + k * 0.18, 0.079, 0.48, 0.079, black, -0.72);
  }
  for (let j = 0; j < 10; j++) hull.box(0, 1.78, 1.43 + 0.135 * j, 2.57, 0.06, 0.074, black);
  top.put(barrel, 0, 0.16, 0, 1.39, 0.34, 1.39, black);
  top.put(bevel, 0, 0.62, 0, 1.84, 1.06, 2.17, paint, 0, Math.PI / 8);
  top.box(0, 0.58, 1.67, 2.77, 0.67, 0.57, steel);
  for (let i = -1; i <= 1; i++) top.box(i * 0.86, 0.6, 1.89, 0.79, 0.5, 0.31, paint);
  top.box(0, 0.61, 2.055, 0.15, 0.44, 0.04, accent, 0, 0, -0.36);
  top.put(barrel, 0.57, 1.2, 0.21, 0.54, 0.16, 0.54, steel);
  top.put(barrel, 0.57, 1.32, 0.21, 0.44, 0.12, 0.44, paint);
  top.box(-0.68, 1.28, -0.36, 0.64, 0.46, 0.51, steel);
  top.box(-0.68, 1.32, -0.63, 0.52, 0.19, 0.06, 0x79c5db);
  top.put(barrel, 1.04, 2.04, 1.29, 0.021, 2.31, 0.021, black, 0.12);
  top.put(barrel, 1.04, 1.1, 1.16, 0.08, 0.48, 0.08, steel);
  top.box(0, 0.63, -1.67, 0.87, 0.68, 0.77, steel);
  gun.put(barrel, 0, 0, -3.21, 0.16, 3.98, 0.16, paint, Math.PI / 2);
  for (const [z, r, d, c] of [
    [1.88, 0.33, 0.88, steel],
    [2.7, 0.23, 0.66, steel],
    [4.58, 0.18, 0.18, accent],
    [5.21, 0.235, 0.61, steel],
    [5.53, 0.16, 0.04, black],
  ])
    gun.put(barrel, 0, 0, -z, r, d, r, c, Math.PI / 2);
  const body = hull.build(root),
    turret = top.build(root),
    cannon = gun.build(turret);
  body.scale.set(width, 1, len);
  turret.position.set(0, 1.7, -0.24);
  turret.scale.setScalar(width);
  cannon.position.y = 0.64;
  const shadow = new T.Mesh(
    new T.PlaneGeometry(6, 8),
    new T.MeshBasicMaterial({ color: 0x13130f, transparent: true, opacity: 0.42, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.07;
  root.add(shadow);
  return { root, body, turret, cannon };
}
function sky(scene, snow) {
  const sky = new T.Mesh(
    new T.SphereGeometry(520, 40, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { snow: { value: snow ? 1 : 0 } },
      vertexShader:
        "varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `varying vec3 ray;uniform float snow;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      void main(){
        vec3 d=normalize(ray);float t=clamp(d.y,0.,1.);
        vec3 horizon=mix(vec3(.99,.73,.52),vec3(.88,.91,.96),snow);
        vec3 c=mix(horizon,vec3(.14,.29,.46),pow(t,.49));
        vec2 p=d.xz/(t+.11)*1.9;
        float clouds=noise(p)*.50+noise(p*2.4)*.28+noise(p*5.2)*.14+noise(p*12.)*.08;
        c=mix(c,mix(vec3(.61,.53,.52),vec3(1.,.89,.73),clouds),smoothstep(.45,.8,clouds)*.77);
        float sun=max(0.,dot(d,normalize(vec3(.57,.24,-1.))));
        c+=vec3(1.,.63,.29)*(pow(sun,12.)*.34+pow(sun,175.)*.84+pow(sun,2600.));
        gl_FragColor=vec4(c,1.);}`,
    }),
  );
  sky.renderOrder = -1;
  scene.add(sky);
  return sky;
}
function ground(scene, f, rnd) {
  const snow = f.map === 1;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = snow ? "#c6d2d6" : "#8c8953";
  ctx.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 46000; i++) {
    const v = rnd() * 19;
    ctx.fillStyle = rnd() > 0.48 ? "#4c382421" : "#ffde9e1c";
    ctx.fillRect(1024 * rnd(), 1024 * rnd(), v, v * 0.6);
  }
  const texture = new T.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.repeat.set(8, 8);
  texture.anisotropy = 4;
  texture.encoding = T.sRGBEncoding;
  const g = new T.PlaneGeometry(460, 460, 128, 128);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position,
    colors = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i),
      r = Math.hypot(x, z);
    const hill = clamp((Math.max(Math.abs(x), Math.abs(z)) - 114) * 0.045, 0, 1);
    pos.setY(i, height(x, z) + hill * (1.5 + 5 * rnd() + 2 * Math.sin(z * 0.092)));
    let shade = 1;
    for (const b of f.cover) {
      const dx = Math.max(0, Math.abs(x - b.x + 1.6) - b.w);
      const dz = Math.max(0, Math.abs(z - b.z - 1.4) - b.d);
      shade = Math.min(shade, 0.42 + 0.58 * clamp(Math.hypot(dx, dz) / 4.6, 0, 1));
    }
    const road = Math.min(Math.abs(x), Math.abs(z), Math.abs(r - 46) * 0.85) < 4 + rnd() * 2;
    const v =
      shade *
      (0.84 + rnd() * 0.16 + 0.08 * Math.cos(x * 0.34) * Math.sin(z * 0.27)) *
      (road ? (snow ? 0.63 : 1.25) : 1);
    colors.push(v, road ? v * 0.89 : v, road ? v * 0.87 : v);
  }
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  const mesh = new T.Mesh(g, new T.MeshLambertMaterial({ map: texture, vertexColors: true }));
  mesh.receiveShadow = true;
  scene.add(mesh);
  const town = new Parts(),
    land = new Parts();
  for (const b of f.cover) {
    const { x, z, w, d, h, kind } = b,
      y = height(x, z);
    if (kind === 2) {
      town.put(stone, x, y + h * 0.24, z, w * 1.13, h * 0.8, d * 1.12, 0x676866, 0.19, 0.13, 0.1);
      town.put(stone, x - w * 0.44, y + h * 0.16, z + d * 0.38, w * 0.69, h * 0.55, d * 0.74, 0x827c6c);
    } else {
      town.box(x, y + h / 2 - 0.6, z, 2 * w, h + 1.2, d * 2, kind ? 0x786451 : 0x907865);
      town.box(x, y + h, z, 2 * w + 0.53, 0.38, 2 * d + 0.56, snow ? 0xc7cecc : 0x4b4b43);
      for (const s of [-1, 1]) {
        for (let j = -w + 1.6; j < w - 1; j += 2.4) {
          town.box(x + j, y + h * 0.67, z + s * (d + 0.03), 1.45, 1.3, 0.14, 0x2e3940);
          town.box(x + j, y + h * 0.67, z + s * (d + 0.11), 0.09, 1.3, 0.08, 0xaf9e88);
        }
        town.box(x + s * w, y + 1.8, z, 0.2, 3.8, 4, 0x414747);
        town.box(x + s * w, y + 4, z, 0.32, 0.35, 4.3, 0xca8b3c);
        town.box(x, y + 0.63, z + s * d, w * 2 + 0.15, 1.48, 0.26, 0x57544b);
      }
      if (kind === 1) {
        town.put(barrel, x - w * 0.52, y + h + 2, z, 1.25, 4, 1.25, 0x5e6262);
        town.put(barrel, x - w * 0.52, y + h + 3.36, z, 1.27, 0.48, 1.27, 0xcf6138);
      } else {
        town.box(x + w * 0.48, y + h + 0.62, z - 1, 3, 1.28, 3, 0x41474b);
        town.put(barrel, x - w * 0.61, y + h + 3, z + 1, 0.43, 6, 0.43, 0x473e39);
      }
    }
  }
  // Two broken ridgelines. Every strip shares its summit with the next one.
  for (let layer = 0; layer < 2; layer++) {
    const geo = new T.BufferGeometry(),
      points = [],
      tones = [],
      indices = [],
      steps = 164,
      levels = 6;
    for (let i = 0; i <= steps; i++) {
      const a = (tau * i) / steps;
      const high =
        (layer ? 74 : 39) +
        16 * Math.cos(7 * a) +
        8 * Math.sin(16 * a) +
        8 * Math.sin(39 * a) +
        6 * Math.cos(21 * a);
      for (let j = 0; j <= levels; j++) {
        const k = j / levels,
          r = (layer ? 202 : 159) + k * 62 + Math.sin(a * 48 + k) * 8 + 5 * Math.cos(a * 11);
        const y = -5 + high * k + (j === levels ? 0 : 6 * Math.sin(i * 3.7 + j * 2));
        points.push(Math.sin(a) * r, y, -Math.cos(a) * r);
        const tone = new T.Color(layer ? (snow ? 0x7d8b9b : 0x837874) : snow ? 0x536679 : 0x4d5550);
        tone.lerp(new T.Color(snow ? 0xc4d2df : 0xe6b791), 0.57 * (1 - k));
        if (y > (snow ? 43 : 60) + Math.sin(i * 4) * 6) tone.set(0xe4dedd);
        tone.multiplyScalar(0.65 + 0.4 * rnd());
        tones.push(tone.r, tone.g, tone.b);
        if (i && j) {
          const n = i * (levels + 1) + j,
            s = n - levels - 1;
          indices.push(n, s, s - 1, n, s - 1, n - 1);
        }
      }
    }
    geo.setAttribute("position", new T.Float32BufferAttribute(points, 3));
    geo.setAttribute("color", new T.Float32BufferAttribute(tones, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    scene.add(
      new T.Mesh(
        geo,
        new T.MeshLambertMaterial({ side: T.DoubleSide, fog: false, flatShading: true, vertexColors: true }),
      ),
    );
  }
  const forest = [0x283e35, 0x334635, 0x414b32, 0x384940];
  for (let j = 0; j < 710; j++) {
    let x = (rnd() - 0.5) * 326,
      z = (rnd() - 0.5) * 326;
    const outside = Math.max(Math.abs(x), Math.abs(z)) > 114;
    if (!outside && (rnd() > 0.22 || Math.min(Math.abs(x), Math.abs(z)) < 11 || Math.hypot(x, z) < 25))
      continue;
    const h = (outside ? 7 : 4) + rnd() * (outside ? 12 : 5),
      y = height(x, z) - 0.38;
    const batch = outside ? land : town;
    batch.put(barrel, x, y + h * 0.22, z, h * 0.023, h * 0.54, h * 0.023, 0x483c30);
    for (let layer = 0; layer < 3; layer++) {
      const r = h * (0.245 - 0.055 * layer);
      batch.put(
        pine,
        x,
        y + h * (0.42 + 0.18 * layer),
        z,
        r,
        h * 0.42,
        r,
        snow && layer === 2 ? 0x96adb0 : forest[j % 4],
        0,
        j,
      );
    }
  }
  for (let i = 0; i < 1160; i++) {
    const x = (rnd() - 0.5) * 230,
      z = (rnd() - 0.5) * 230;
    if (Math.min(Math.abs(x), Math.abs(z)) < 5) continue;
    const w = 0.08 + rnd() * 0.26;
    land.put(pine, x, height(x, z) + w * 0.38, z, w, w * 1.9, w, snow ? 0x7c8481 : 0x646134, 0, i, 0.42);
  }
  for (const s of [-1, 1])
    for (let i = -110; i <= 110; i += 10) {
      for (const [x, z] of [
        [s * edge, i],
        [i, s * edge],
      ]) {
        town.box(x, height(x, z) + 0.6, z, 0.26, 1.3, 0.26, 0x434a4f);
        town.box(x, height(x, z) + 1.1, z, 0.28, 0.28, 0.28, 0xf88631);
      }
    }
  land.build(scene, false);
  town.build(scene);
  const ring = new T.RingGeometry(zone - 0.34, zone, 100);
  ring.rotateX(-Math.PI / 2);
  const pts = ring.attributes.position;
  for (let i = 0; i < pts.count; i++) pts.setY(i, height(pts.getX(i), pts.getZ(i)) + 0.1);
  const circle = new T.Mesh(ring, new T.MeshBasicMaterial({ color: 0xffe9a2, side: T.DoubleSide }));
  scene.add(circle);
  const mast = new Parts();
  mast.put(barrel, 0, 3.7, 0, 0.11, 7.4, 0.11, 0x484846);
  mast.box(0.96, 6.55, 0, 2, 1.15, 0.12, 0xf4ad31);
  mast.build(scene);
  return circle;
}

// Keep renderer and GPU context alive between sorties. Dispose per-map resources.
export function viewport(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.outputEncoding = T.sRGBEncoding;
  const gl = renderer.getContext(),
    debug = gl.getExtension("WEBGL_debug_renderer_info");
  const software =
    debug && /swiftshader|llvmpipe|software/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL));
  renderer.shadowMap.enabled = !software;
  renderer.shadowMap.type = T.PCFShadowMap;
  const cam = new T.PerspectiveCamera(59, 1, 0.22, 700);
  const cubeGeo = new T.BoxGeometry(),
    smokeGeo = new T.IcosahedronGeometry(1, 0);
  let scene, skyMesh, ring, actors, particles, rounds, tracks, index;
  const treadMatrix = new T.Matrix4(),
    trailScale = new V(0.84, 0.031, 0.47);
  function start(f) {
    if (scene) {
      tracks.dispose();
      scene.traverse((obj) => {
        if (!obj.isMesh) return;
        if (obj.geometry !== cubeGeo && obj.geometry !== smokeGeo) obj.geometry.dispose();
        if (obj.material !== flat) {
          obj.material.map?.dispose();
          obj.material.dispose();
        }
      });
      scene.children.filter((o) => o.isDirectionalLight).forEach((o) => o.shadow.dispose());
    }
    scene = new T.Scene();
    scene.fog = new T.FogExp2(f.map ? 0xc1d0d9 : 0xd0ac86, 0.0055);
    scene.add(new T.HemisphereLight(f.map ? 0xe2f1ff : 0xe4ecff, 0x907355, 0.86));
    const light = new T.DirectionalLight(f.map ? 0xffecd8 : 0xffe2c5, 1.6);
    light.position.set(92, 114, -80);
    light.castShadow = true;
    Object.assign(light.shadow.camera, { left: -147, right: 147, top: 147, bottom: -147, near: 1, far: 370 });
    const resolution = innerWidth > 900 ? 2048 : 1024;
    light.shadow.mapSize.set(resolution, resolution);
    light.shadow.normalBias = 0.13;
    light.shadow.bias = -0.0003;
    scene.add(light);
    skyMesh = sky(scene, f.map);
    ring = ground(scene, f, rng(139 + f.map));
    actors = f.units.map((t) => tank(scene, t));
    particles = [];
    rounds = [];
    tracks = new T.InstancedMesh(
      cubeGeo,
      new T.MeshBasicMaterial({ color: 0x251f16, transparent: true, opacity: 0.29, depthWrite: false }),
      540,
    );
    tracks.count = 0;
    index = 0;
    tracks.frustumCulled = false;
    scene.add(tracks);
    for (let i = 0; i < 86; i++) {
      const m = new T.Mesh(smokeGeo, new T.MeshBasicMaterial({ transparent: true, depthWrite: false }));
      m.visible = false;
      particles.push(m);
      scene.add(m);
    }
  }
  function puff(x, y, z, dx, dy, dz, r, size, c, duration) {
    const m = particles.find((m) => !m.visible);
    if (!m) return;
    m.visible = true;
    m.position.set(x, y, z);
    m.material.color.set(c);
    m.userData = { dx, dy, dz, r, size, duration, age: 0 };
    m.rotation.set(x, r, y);
  }
  function effect(e) {
    const { x, z, type } = e,
      h = height(x, z) + 2.1;
    const wreck = type === "wreck",
      fired = type === "fire";
    puff(x, h, z, 0, 0, 0, wreck ? 4 : 1.3, 0.1, 0xffd66c, 0.19);
    for (let i = 0; i < (wreck ? 26 : fired ? 5 : 11); i++) {
      const a = Math.random() * tau,
        r = 2 + Math.random() * (wreck ? 10 : 5);
      puff(
        x,
        h,
        z,
        r * Math.sin(a),
        r * 0.8,
        r * Math.cos(a),
        0.22,
        wreck ? 2.6 : 1,
        i % 3 === 0 ? 0xff8522 : 0x786f62,
        (wreck ? 1.8 : 0.61) * (0.5 + Math.random()),
      );
    }
  }
  function resize() {
    cam.aspect = innerWidth / innerHeight;
    cam.updateProjectionMatrix();
    renderer.setPixelRatio(
      Math.min(devicePixelRatio, 1.5, Math.sqrt((software ? 255000 : 1500000) / (innerWidth * innerHeight))),
    );
    renderer.setSize(innerWidth, innerHeight, false);
  }
  function project(x, y, z) {
    vec.set(x, y, z).project(cam);
    return {
      x: ((1 + vec.x) / 2) * innerWidth,
      y: ((1 - vec.y) / 2) * innerHeight,
      visible: vec.z < 1 && vec.z > 0 && Math.abs(vec.x) < 0.97 && Math.abs(vec.y) < 0.98,
    };
  }
  function draw(f, watch, zoom, dt, shake) {
    for (const t of f.units) {
      const { root, body, turret, cannon } = actors[t.id],
        { x, z, yaw, aim } = t;
      root.position.set(x, height(x, z), z);
      if (Math.abs(t.track - (root.userData.at || 0)) > 0.56) {
        const back = t.v > 0 ? 2.8 : -2.8;
        for (const side of [-1.72, 1.72]) {
          const tx = x + side * Math.cos(yaw) - back * Math.sin(yaw),
            tz = z + side * Math.sin(yaw) + back * Math.cos(yaw);
          rot.setFromAxisAngle(vec.set(0, 1, 0), -yaw);
          treadMatrix.compose(vec.set(tx, height(tx, tz) + 0.026, tz), rot, trailScale);
          tracks.setMatrixAt(index++ % 540, treadMatrix);
        }
        tracks.count = Math.min(index, 540);
        tracks.instanceMatrix.needsUpdate = true;
        root.userData.at = t.track;
      }
      root.rotation.order = "YXZ";
      root.rotation.y = -yaw;
      root.rotation.x = (height(x, z - 1.3) - height(x, z + 1.3)) * 0.36 + (t.hp ? t.shot * 0.08 : 0);
      turret.rotation.y = yaw - aim;
      cannon.position.z = t.hp ? t.shot * 2 : 0;
      if (!t.hp) {
        body.material =
          turret.material =
          cannon.material =
          root.userData.char ||=
            new T.MeshLambertMaterial({ color: 0x312d2c });
        turret.rotation.z = 0.24;
        if (Math.random() < dt * 6) puff(x, 2.7, z, -0.4, 3, 0.3, 0.55, 2.1, 0x494443, 2.4);
      } else if (Math.abs(t.v) > 3 && Math.random() < dt * 12) {
        puff(
          x - Math.sin(yaw) * 3,
          height(x, z) + 0.35,
          z + Math.cos(yaw) * 3,
          0,
          0.8,
          0,
          0.35,
          1.4,
          f.map ? 0xe2eced : 0xad916a,
          0.73,
        );
      }
    }
    particles.forEach((m) => {
      if (!m.visible) return;
      const p = m.userData;
      p.age += dt;
      const a = p.age / p.duration;
      if (a >= 1) {
        m.visible = false;
        return;
      }
      m.position.x += dt * p.dx;
      m.position.y += dt * p.dy;
      m.position.z += dt * p.dz;
      m.scale.setScalar(p.r + (p.size - p.r) * a);
      m.material.opacity = 0.91 * (1 - a);
    });
    rounds.forEach((m) => (m.visible = false));
    f.shells.forEach((s, i) => {
      if (!rounds[i]) {
        const m = new T.Mesh(cubeGeo, new T.MeshBasicMaterial({ color: 0xffcb52 }));
        m.scale.set(0.22, 0.22, 4.8);
        rounds[i] = m;
        scene.add(m);
      }
      const m = rounds[i];
      m.visible = true;
      m.position.set(s.x, height(s.x, s.z) + 2.2, s.z);
      m.rotation.y = -Math.atan2(s.dx, -s.dz);
    });
    ring.material.color.set(
      f.contested ? 0xffbd37 : f.control === 1 ? 0x58f5d4 : f.control === -1 ? 0xff4a27 : 0xffe6a0,
    );
    const { x, z, aim } = watch,
      dx = Math.sin(aim),
      dz = -Math.cos(aim),
      y = height(x, z);
    const portrait = cam.aspect < 0.9;
    let back = zoom ? -4.5 : portrait ? 16 : 14;
    for (let d = 1; d < back; d += 0.5) {
      if (
        f.cover.some((b) => Math.abs(x - dx * d - b.x) < b.w + 0.7 && Math.abs(z - dz * d - b.z) < b.d + 0.7)
      ) {
        back = d - 0.8;
        break;
      }
    }
    cam.position.set(
      x - dx * back,
      y + (zoom ? 3.52 : portrait ? 8.4 : 7.1) + shake * Math.random(),
      z - dz * back,
    );
    cam.fov = zoom ? 25 : portrait ? 70 : 56;
    cam.updateProjectionMatrix();
    cam.lookAt(x + dx * 42, y + 2.12, z + dz * 42);
    skyMesh.position.copy(cam.position);
    renderer.render(scene, cam);
  }
  resize();
  return { start, resize, effect, draw, project };
}
