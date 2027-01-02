import { landscape } from "./landscape.js?v=1";
import { focus, dist, ground, kits } from "./world.mjs?v=1";
import { visible } from "./physics.mjs?v=1";
async function engine(canvas, high) {
  if (navigator.gpu) {
    try {
      if (await navigator.gpu.requestAdapter()) {
        const T = await import("./engine/three.webgpu.min.js");
        const renderer = new T.WebGPURenderer({ canvas, antialias: high });
        await renderer.init();
        return { T, renderer, gpu: !!renderer.backend.isWebGPUBackend };
      }
    } catch (err) {
      console.warn("GPU fallback", err);
      const replacement = canvas.cloneNode();
      canvas.replaceWith(replacement);
      canvas = replacement;
    }
  }
  const T = await import("./engine/three.module.min.js");
  return {
    T,
    renderer: new T.WebGLRenderer({ canvas, antialias: high, powerPreference: "high-performance" }),
    gpu: false,
  };
}
export async function createView(canvas, high, seed) {
  const { T, renderer, gpu } = await engine(canvas, high),
    scene = new T.Scene();
  const gl = gpu ? null : renderer.getContext?.();
  const debug = gl?.getExtension("WEBGL_debug_renderer_info");
  const software = debug && /swiftshader|llvmpipe/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL));
  const cam = new T.PerspectiveCamera(76, 1, 0.045, 780);
  renderer.shadowMap.enabled = high;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scenery = landscape(T, scene, high, seed);
  const color = new T.Color(),
    root = new T.Object3D(),
    obj = new T.Object3D(),
    matrix = new T.Matrix4();
  const metal = new T.MeshStandardMaterial({ roughness: 0.66, metalness: 0.17 });
  const glow = new T.MeshBasicMaterial();
  function pool(geo, mat, count) {
    const inst = new T.InstancedMesh(geo, mat, count);
    inst.count = 0;
    inst.frustumCulled = false;
    inst.receiveShadow = true;
    inst.castShadow = high && mat === metal;
    scene.add(inst);
    return inst;
  }
  const cube = pool(new T.BoxGeometry(), metal, 2000),
    round = pool(new T.CylinderGeometry(1, 1, 1, 10), metal, 720);
  const spark = pool(new T.BoxGeometry(), glow, 400),
    cloud = pool(new T.IcosahedronGeometry(1, 0), metal, 350);
  const shadowMat = new T.MeshBasicMaterial({
    color: 0x142839,
    transparent: true,
    depthWrite: false,
    opacity: 0.39,
  });
  const base = pool(new T.CylinderGeometry(1, 1, 1, 16), shadowMat, 90);
  const groups = [cube, round, spark, cloud, base];
  function contact(a, width, len) {
    const x = a.x,
      z = a.z;
    const slopeX = (ground(x + 1, z) - ground(x - 1, z)) * 0.5;
    const slopeZ = (ground(x, z - 1) - ground(x, z + 1)) * 0.5;
    at(x, ground(x, z) + 0.094, z, 0, slopeZ, slopeX);
    part(0, 0, 0, width, 0.025, len, 0xffffff, 0, -a.yaw, 0, base);
  }
  function at(x, y, z, ry = 0, rx = 0, rz = 0) {
    root.position.set(x, y, z);
    root.rotation.set(rx, ry, rz, "YXZ");
    root.updateMatrix();
  }
  function part(x, y, z, w, h, d, c, rx = 0, ry = 0, rz = 0, m = cube) {
    if (m.count >= m.instanceMatrix.count) return;
    obj.position.set(x, y, z);
    obj.scale.set(w, h, d);
    obj.rotation.set(rx, ry, rz, "YXZ");
    obj.updateMatrix();
    matrix.multiplyMatrices(root.matrix, obj.matrix);
    m.setMatrixAt(m.count, matrix);
    m.setColorAt(m.count++, color.set(c));
  }
  const ink = 0x1b2429,
    light = 0x7fffe4,
    hot = 0xff6937;
  function truck(a, far) {
    contact(a, 2.26, 3.91);
    const body = a.hp ? (a.side === 1 ? 0x2b5962 : 0x5d6241) : 0x292929;
    const band = a.side === 1 ? light : hot;
    at(a.x, a.y, a.z, -a.yaw, a.pitch, a.roll);
    part(0, 1.03, 0, 3.35, 1.08, 6.4, body);
    part(0, 2, -1.9, 3.15, 1.72, 2.4, body);
    part(0, 2.13, -1.92, 3.22, 0.74, 2.43, ink);
    part(0, 2.2, 1.33, 3.14, 1.75, 3.52, a.hp ? 0x4c584e : ink);
    part(0, 1, -3.29, 2, 0.7, 0.15, ink);
    if (!far) {
      part(0, 0.72, -3.36, 3.55, 0.24, 0.22, 0x38403f);
      part(0, 2.15, -3.16, 0.085, 0.76, 0.12, body);
      part(-1.24, 3.43, 0.16, 0.04, 1.89, 0.04, ink);
      part(0, 3.1, 1.35, 3.22, 0.125, 3.65, 0xabb9ae);
      for (let i = -2; i <= 2; i++) part(0, 1.23 + i * 0.092, -3.381, 1.68, 0.033, 0.055, 0x5e675e);
      for (const k of [-1, 1]) part(k * 1.78, 2.02, -2.59, 0.22, 0.56, 0.23, ink);
    }
    if (a.hp) part(0, 2.56, 3.11, 2.72, 0.32, 0.1, band, 0, 0, 0, spark);
    for (const k of [-1, 1]) {
      part(k * 1.22, 1.2, -3.25, 0.47, 0.32, 0.16, a.hp ? 0xffecad : ink, 0, 0, 0, spark);
      if (!far) {
        part(k * 1.59, 2.4, 0.3, 0.08, 1.27, 0.16, ink);
        part(k * 1.59, 2.4, 2.38, 0.08, 1.27, 0.16, ink);
        part(k * 1.31, 1.05, 3.26, 0.36, 0.19, 0.08, 0xff3622, 0, 0, 0, spark);
      }
      for (const z of [-2, 1, 2.35]) {
        const y = 0.72 + 0.085 * Math.sin(a.stride * 2 + z);
        part(k * 1.62, y, z, 0.68, 0.5, 0.68, ink, 0, 0, 1.57, round);
        if (!far) {
          part(k * 1.89, y, z, 0.4, 0.08, 0.4, body, 0, 0, 1.57, round);
          part(k * 1.94, y, z, 0.05, 0.14, 0.7, 0x778183, -a.stride * 1.45);
        }
      }
    }
  }
  function soldier(a, far) {
    contact(a, 0.54, 0.61);
    at(a.x, a.y, a.z, -a.yaw);
    const paint = !a.side ? 0xc38d49 : a.side === 1 ? 0x347286 : 0x766248;
    const gait = Math.min(1, Math.abs(a.speed) * 0.28),
      sway = Math.sin(a.stride * 2.25) * gait,
      b = 0.042 * Math.abs(sway);
    const reload = a.reload ? Math.sin((Math.PI * a.reload) / kits[a.kit].reload) : 0;
    part(0, 1.17 + b, 0, 0.55, 0.7, 0.38, paint, -gait * 0.12);
    part(0, 1.68 + b, -0.04, 0.34, 0.36, 0.35, 0x977967);
    part(0, 1.83 + b, -0.05, 0.41, 0.18, 0.43, ink);
    if (!far) part(0, 1.22 + b, 0.28, 0.45, 0.59, 0.23, ink);
    for (const s of [-1, 1]) {
      part(s * 0.16, 0.49, -s * sway * 0.25, 0.237, 0.94, 0.26, ink, s * sway * 0.6);
      part(s * 0.33, 1.26 + b, -0.21, 0.19, 0.68, 0.2, paint, a.side ? 1.1 - reload * 0.53 : -s * sway * 0.5);
    }
    if (a.side)
      part(0.15, 1.41 + b - reload * 0.14, -0.59, 0.15, 0.14, 0.81, ink, a.pitch + reload * 0.68 + a.kick);
  }
  function quad(a, t) {
    at(a.x, a.y, a.z, -a.yaw, a.pitch, a.roll);
    part(0, 0, 0, 0.65, 0.34, 0.9, ink);
    part(0, 0.065, 0.44, 0.4, 0.105, 0.04, hot, 0, 0, 0, spark);
    for (const k of [-1, 1])
      for (const n of [-1, 1]) {
        part(k * 0.4, 0, n * 0.42, 0.13, 0.12, 1, ink, 0, k * n * 0.76);
        part(k * 0.74, 0.12, n * 0.73, 0.15, 0.26, 0.15, 0x55616b, 0, 0, 0, round);
        part(k * 0.74, 0.29, n * 0.73, 1.18, 0.032, 0.11, 0x171d20, 0, k * n * t * 88);
      }
  }
  function compound(w) {
    for (const c of w.cover) {
      at(c.x, ground(c.x, c.z), c.z);
      if (!c.hp) {
        part(0, 0.23, 0, c.w * 2, 0.7, c.d * 2, 0x453a30);
        continue;
      }
      part(0, c.h / 2 - 0.4, 0, c.w * 2, c.h + 0.8, c.d * 2, c.mat === "timber" ? 0x895e42 : 0x7d8c8e);
      part(0, c.h, 0, c.w * 2 + 0.67, 0.52, c.d * 2 + 0.55, 0xe7eef1);
      part(-c.w * 0.45, c.h + 0.62, 1, 1.07, 1.48, 1, 0x575456);
      part(c.w * 0.26, 1.05, c.d, 1.64, 2.2, 0.12, 0x3c484a);
      part(-c.w * 0.78, c.h * 0.5, c.d, 0.16, c.h, 0.16, 0x44494c);
      for (const k of [-1, 1]) {
        part(c.w * k, c.h * 0.65, 0, 0.1, 1.14, 4, 0x334047);
        part(0, c.h * 0.65, k * c.d, c.w * 1.5, 1.14, 0.1, 0x36454c);
        for (let n = -1; n < 2; n++) part(c.w * 0.42 * n, c.h * 0.65, k * c.d, 0.125, 1.15, 0.16, 0x63636a);
      }
    }
    if (w.mode !== "run")
      for (const p of w.posts) {
        at(p.x - 9, ground(p.x - 9, p.z), p.z);
        part(0, 6, 0, 0.29, 12, 0.29, ink);
        part(
          1.85,
          10,
          0,
          3.6,
          2,
          0.12,
          p.side === 1 ? light : p.side === -1 ? hot : 0xffd17c,
          0,
          0,
          0,
          spark,
        );
      }
  }
  const projectPoint = new T.Vector3();
  function project(a, dy) {
    projectPoint.set(a.x, a.y + dy, a.z).project(cam);
    if (
      projectPoint.z < 0 ||
      projectPoint.z > 1 ||
      Math.abs(projectPoint.x) > 1 ||
      Math.abs(projectPoint.y) > 1
    )
      return null;
    return [((1 + projectPoint.x) * innerWidth) / 2, ((1 - projectPoint.y) * innerHeight) / 2];
  }
  function resize() {
    cam.aspect = innerWidth / innerHeight;
    cam.fov = cam.aspect < 0.8 ? 96 : 76;
    cam.updateProjectionMatrix();
    renderer.setPixelRatio(
      Math.min(
        software ? 0.54 : high ? 1.5 : 1,
        devicePixelRatio,
        Math.sqrt((high ? 2560000 : 960000) / (innerWidth * innerHeight)),
      ),
    );
    renderer.setSize(innerWidth, innerHeight, false);
  }
  resize();
  function draw(w, id, mode, elapsed) {
    const p = w.players[id],
      driver = focus(w, p),
      a = mode === 2 ? w.units.find((u) => u.hp && u.side > 0 && u.id !== driver.id) || driver : driver;
    const air = a.kind === "drone",
      car = a.kind === "truck",
      back = mode === 0 ? 0 : air ? 4 : car ? 10 : 5;
    const sway = air || car ? 0 : Math.sin(a.stride * 4.5) * 0.036;
    const x = a.x - Math.sin(a.yaw) * back,
      z = a.z + Math.cos(a.yaw) * back;
    cam.position.set(
      x,
      Math.max(ground(x, z) + 0.65, a.y + (air ? 0 : car ? 3.09 : 1.58) + back * 0.34 + sway),
      z,
    );
    cam.rotation.set(a.pitch + (a.kick || 0) - (back ? 0.19 : car ? 0.1 : 0), -a.yaw, a.roll * 0.92, "YXZ");
    cam.updateMatrixWorld();
    scenery(cam, w, elapsed);
    for (const g of groups) g.count = 0;
    compound(w);
    const marks = [];
    for (const u of [...w.units, ...Object.values(w.players)]) {
      if (u.car || (u === a && !back) || (!u.hp && u.kind !== "truck")) continue;
      const d = dist(a, u),
        far = d > 56;
      if (d > 235 || (far && !visible(w, a, u))) continue;
      if (u.kind === "truck") truck(u, far);
      else soldier(u, far);
      if (u.hp && u.side && (u.kind === "truck" || d < 48)) {
        const xy = project(u, u.kind === "truck" ? 4.6 : 2.56);
        if (xy) marks.push({ xy, d, side: u.side, role: u.role });
      }
    }
    for (const q of Object.values(w.players)) {
      if (q.drone?.hp && (q.drone !== a || back)) quad(q.drone, w.t);
    }
    if (!back && !air && !car) {
      const k = Math.sin((Math.PI * a.reload) / kits[a.kit].reload);
      root.matrix.copy(cam.matrixWorld);
      part(0.255, -0.254 - k * 0.12, -0.54 + a.kick, 0.15, 0.185, 0.66, ink, k * 0.76);
      part(0.255, -0.167 - k * 0.12, -0.5, 0.102, 0.027, 0.19, light, k * 0.76, 0, 0, spark);
    }
    for (const shot of w.shots) {
      at(shot.x, shot.y, shot.z);
      part(0, 0, 0, 0.28, 0.16, 0.28, shot.side === 1 ? light : hot, 0, 0, 0, spark);
    }
    for (const e of w.events) {
      const age = w.t - e.t;
      if (age < 0 || age > 1.9 || !["hit", "lost", "wreck", "spark"].includes(e.type)) continue;
      at(e.x, e.y + 0.5, e.z);
      const size = e.type === "spark" ? 0.25 : 1;
      for (let i = 0; i < 18; i++) {
        const r = age * size * (5 + (i % 5)),
          dx = Math.cos(i * 3.5) * r,
          dz = Math.sin(i * 3.5) * r;
        if (age < 0.82)
          part(
            dx,
            r * 1.25 - 6 * age * age,
            dz,
            size * 0.24,
            0.25,
            0.25,
            i % 2 ? hot : 0xffd455,
            0,
            i,
            i,
            spark,
          );
        const h = size * Math.min(age * 6, 1.9 - age) * (1 + (i % 3));
        if (i < 9)
          part(
            dx * 0.29,
            age * (3 + i * 0.64),
            dz * 0.29,
            h,
            h,
            h,
            age < 0.26 ? 0xff9a25 : 0x514d48,
            i,
            0,
            i,
            cloud,
          );
      }
    }
    for (const g of groups) {
      g.instanceMatrix.needsUpdate = true;
      if (g.instanceColor) g.instanceColor.needsUpdate = true;
    }
    renderer.render(scene, cam);
    return marks;
  }
  function dispose() {
    const list = new Set();
    scene.traverse((x) => {
      if (x.dispose && x.isInstancedMesh) x.dispose();
      if (x.geometry) list.add(x.geometry);
      if (x.material) {
        list.add(x.material);
        if (x.material.map) list.add(x.material.map);
      }
    });
    for (const item of list) item.dispose();
    renderer.dispose();
  }
  return { draw, resize, dispose, backend: gpu ? "WebGPU" : "WebGL" };
}
