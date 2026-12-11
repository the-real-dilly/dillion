// Dilly Motorsport - renderer: scene, lighting, sky, cameras, car meshes (cars.js or built-in placeholders), effects.
import * as THREE from "three";
import { clamp, lerp, mulberry32 } from "./util.js?v=20261211011758";
import { posAt, wrapS } from "./tracks.js?v=20261211011758";
import { buildTrackScene, makeSky } from "./trackmesh.js?v=20261211011758";

export const QUALITY = {
  low: { pr: 0.75, shadows: false, shadowSize: 1024, far: 1600, aa: false },
  medium: { pr: 1, shadows: true, shadowSize: 2048, far: 2600, aa: true },
  high: { pr: 1.5, shadows: true, shadowSize: 4096, far: 3800, aa: true }
};
export const CAMERAS = ["chase", "hood", "cockpit", "tv"];

// ---------------------------------------------------------------------------------------------
// placeholder cars (used when cars.js is not available)
// ---------------------------------------------------------------------------------------------
const PAL = [0x2f8f4e, 0xd8262e, 0x1f5fb0, 0xf2c14e, 0x7b3fb5, 0xef7d22, 0x20a5a5, 0xe84a8a, 0x8bc34a, 0x455a64, 0xffffff, 0x222222];
function placeholderCar(series, liveryId) {
  const g = new THREE.Group();
  const col = PAL[((liveryId % PAL.length) + PAL.length) % PAL.length];
  const paint = new THREE.MeshStandardMaterial({ color: col, roughness: 0.35, metalness: 0.3 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.6 });
  const tyre = new THREE.MeshStandardMaterial({ color: 0x101012, roughness: 0.9 });
  const rim = new THREE.MeshStandardMaterial({ color: 0xc9ced6, roughness: 0.3, metalness: 0.8 });
  const add = (geo, mat, x, y, z, parent = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  const wheels = [];
  if (series === "formula") {
    add(new THREE.BoxGeometry(0.75, 0.45, 3.4), paint, 0, 0.42, 0.2);
    add(new THREE.BoxGeometry(0.35, 0.25, 1.5), paint, 0, 0.32, 2.5);
    add(new THREE.BoxGeometry(1.6, 0.42, 1.7), paint, 0, 0.36, -0.4);
    add(new THREE.BoxGeometry(1.9, 0.05, 0.55), dark, 0, 0.12, 2.95);
    add(new THREE.BoxGeometry(1.0, 0.06, 0.45), dark, 0, 0.95, -2.35);
    add(new THREE.BoxGeometry(0.05, 0.55, 0.5), dark, -0.5, 0.7, -2.3); add(new THREE.BoxGeometry(0.05, 0.55, 0.5), dark, 0.5, 0.7, -2.3);
    add(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf2c14e, roughness: 0.3 }), 0, 0.8, 0.0);
  } else {
    add(new THREE.BoxGeometry(1.95, 0.62, 5.0), paint, 0, 0.62, 0);
    add(new THREE.BoxGeometry(1.6, 0.5, 2.2), paint, 0, 1.15, -0.4);
    add(new THREE.BoxGeometry(1.55, 0.44, 2.0), new THREE.MeshStandardMaterial({ color: 0x1b2430, roughness: 0.1, metalness: 0.4 }), 0, 1.15, -0.38);
    add(new THREE.BoxGeometry(1.9, 0.06, 0.25), dark, 0, 1.0, -2.45);
  }
  const wpos = series === "formula" ? [[0.78, 1.7, 0.33], [-0.78, 1.7, 0.33], [0.76, -1.8, 0.35], [-0.76, -1.8, 0.35]] : [[0.81, 1.45, 0.365], [-0.81, 1.45, 0.365], [0.81, -1.4, 0.365], [-0.81, -1.4, 0.365]];
  for (const [x, z, r] of wpos) {
    const piv = new THREE.Group(); piv.position.set(x, r, z); g.add(piv);
    const w = new THREE.Group(); piv.add(w);
    const t = add(new THREE.CylinderGeometry(r, r, series === "formula" ? 0.36 : 0.3, 18), tyre, 0, 0, 0, w); t.rotation.z = Math.PI / 2;
    const h = add(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.32, 10), rim, 0, 0, 0, w); h.rotation.z = Math.PI / 2;
    wheels.push({ piv, w, r });
  }
  g.rotation.order = "YXZ";
  g.userData.ph = { wheels };
  g.userData.cam = series === "formula"
    ? { cockpit: new THREE.Vector3(0, 0.76, 0.11), hood: new THREE.Vector3(0, 0.6, 1.3), chase: new THREE.Vector3(0, 2.2, -7.5) }
    : { cockpit: new THREE.Vector3(0.35, 1.12, -0.02), hood: new THREE.Vector3(0, 1.1, 1.35), chase: new THREE.Vector3(0, 2.8, -8.5) };
  return g;
}
function placeholderUpdate(mesh, car) {
  mesh.position.set(car.x, car.y, car.z);
  mesh.rotation.set(car.pitch, car.yaw, car.roll);
  mesh.visible = !car.hidden;
  const ph = mesh.userData.ph;
  for (let i = 0; i < 4; i++) {
    const w = ph.wheels[i];
    w.w.rotation.x = car.wheelSpin[i] % (Math.PI * 2);
    if (i < 2) w.piv.rotation.y = -car.steerAngle;
    w.piv.position.y = w.r + clamp(car.susp[i], -0.05, 0.1);
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// view adapter for cars.js: it applies rotation.set(-pitch, yaw, -roll), steers pivots by +steerAngle and orders
// wheels with FL at -X. Our state uses three.js conventions (pitch + = nose down, roll + = right side down,
// steerAngle + = right, FL at +X), so we hand it a mirrored view.
// ---------------------------------------------------------------------------------------------
function makeView() {
  return { wheelSpin: [0, 0, 0, 0], susp: [0, 0, 0, 0], slip: [0, 0, 0, 0], surface: ["asphalt", "asphalt", "asphalt", "asphalt"] };
}
const SWAP = [1, 0, 3, 2];
function fillView(v, c) {
  v.id = c.id; v.series = c.series; v.liveryId = c.liveryId; v.x = c.x; v.y = c.y; v.z = c.z;
  v.yaw = c.yaw; v.pitch = -c.pitch; v.roll = -c.roll;
  v.speed = c.speed; v.rpm = c.rpm; v.maxRpm = c.maxRpm; v.gear = c.gear; v.throttle = c.throttle; v.brake = c.brake;
  v.steer = -c.steer; v.steerAngle = -c.steerAngle;
  for (let i = 0; i < 4; i++) { const j = SWAP[i]; v.wheelSpin[i] = c.wheelSpin[j]; v.susp[i] = c.susp[j]; v.slip[i] = c.slip[j]; v.surface[i] = c.surface[j]; }
  v.damage = c.damage; v.boost = c.boost; v.drafting = c.drafting; v.inPit = c.inPit; v.retired = c.retired; v.hidden = c.hidden;
  v.driverName = c.driverName; v.number = c.number;
  return v;
}

// ---------------------------------------------------------------------------------------------
export function createRenderer(canvas, opts = {}) {
  const q = QUALITY[opts.quality] || QUALITY.medium;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: q.aa, powerPreference: "high-performance", preserveDrawingBuffer: !!opts.preserve });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * q.pr);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = q.shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1, 0.08, q.far);
  const R = {
    renderer, scene, camera, quality: opts.quality || "medium", q, cars: new Map(), track: null, T: null, def: null,
    camMode: "chase", camState: { init: false, pos: new THREE.Vector3(), look: new THREE.Vector3(), yaw: 0, tvIdx: -1 },
    carsMod: opts.carsMod || null, fx: null, sun: null, hemi: null, startLights: [], paceBar: null, tvCams: [], views: new Map(), time: 0
  };
  return R;
}

export function setQuality(R, name) {
  const q = QUALITY[name] || QUALITY.medium;
  R.quality = name; R.q = q;
  R.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * q.pr);
  R.renderer.shadowMap.enabled = q.shadows;
  if (R.sun) R.sun.castShadow = q.shadows;
  R.camera.far = q.far; R.camera.updateProjectionMatrix();
  R.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
}

export function resize(R, w, h) {
  R.renderer.setSize(w, h, false);
  R.camera.aspect = w / Math.max(1, h);
  R.camera.updateProjectionMatrix();
  if (R.fx && R.fx.setViewportHeight) R.fx.setViewportHeight(h);
}

// build the world for a track
export function loadTrack(R, T, def) {
  const scene = R.scene;
  // clear old
  for (const ch of scene.children.slice()) scene.remove(ch);
  R.cars.clear(); R.views.clear();
  const env = def.env || {};
  const sky = env.sky || "day";
  R.track = buildTrackScene(T, def, R.quality);
  scene.add(R.track);
  R.startLights = R.track.userData.startLights;
  R.sky = makeSky(sky);
  scene.add(R.sky);
  const fogCol = { day: 0xcfe0ee, dusk: 0xe7a98a, night: 0x0d1526 }[sky];
  scene.fog = new THREE.Fog(fogCol, sky === "night" ? 260 : 500, R.q.far * 0.95);
  scene.background = new THREE.Color(fogCol);
  // lights
  const sunCol = { day: 0xfff3e0, dusk: 0xffb070, night: 0x9fb4ff }[sky];
  const sunI = { day: 2.6, dusk: 1.6, night: 0.55 }[sky];
  const hemiI = { day: 0.85, dusk: 0.7, night: 0.9 }[sky];
  R.hemi = new THREE.HemisphereLight(sky === "night" ? 0x6f86c0 : 0xcfe6ff, sky === "night" ? 0x2a2620 : 0x5a5040, hemiI);
  scene.add(R.hemi);
  if (sky === "night") { const amb = new THREE.AmbientLight(0xffe2b8, 0.55); scene.add(amb); }
  R.sun = new THREE.DirectionalLight(sunCol, sunI);
  R.sun.position.set(300, sky === "dusk" ? 160 : 520, 200);
  R.sun.castShadow = R.q.shadows;
  R.sun.shadow.mapSize.set(R.q.shadowSize, R.q.shadowSize);
  const sc = R.sun.shadow.camera; sc.left = -90; sc.right = 90; sc.top = 90; sc.bottom = -90; sc.near = 10; sc.far = 1400;
  R.sun.shadow.bias = -0.0004; R.sun.shadow.normalBias = 0.6;
  scene.add(R.sun); scene.add(R.sun.target);
  R.renderer.toneMappingExposure = sky === "night" ? 1.25 : sky === "dusk" ? 1.05 : 1.0;
  // TV camera spots along the track
  R.tvCams = [];
  const rnd = mulberry32(5);
  for (let s = 0; s < T.L; s += 160) {
    const side = rnd() < 0.5 ? -1 : 1;
    const p = posAt(T, s, 0, {});
    const wl = side < 0 ? p.wallLatL : p.wallLatR;
    const c = posAt(T, s, wl + side * 6, {});
    R.tvCams.push({ s, x: c.x, y: Math.max(c.y, p.y) + 5 + rnd() * 6, z: c.z });
  }
  R.T = T; R.def = def;
  // effects (cars.js)
  if (R.carsMod && R.carsMod.createEffects) {
    try { if (R.fx && R.fx.dispose) R.fx.dispose(); R.fx = R.carsMod.createEffects(scene, {}); } catch (e) { R.fx = null; }
  }
  R.camState.init = false;
}

function carMesh(R, car) {
  let m = R.cars.get(car);
  if (m) return m;
  const mod = R.carsMod;
  const series = car.isPace || car.series === "pace" ? "stock" : car.series;
  if (mod && mod.makeCarMesh) {
    try { m = mod.makeCarMesh(series, car.isPace ? 0 : car.liveryId, { number: car.isPace ? 0 : car.number, driverName: car.driverName, cockpit: !!car.isPlayer }); m.userData.helper = true; }
    catch (e) { m = null; }
  }
  if (!m) m = placeholderCar(series, car.isPace ? 10 : car.liveryId);
  if (car.isPace) {
    // pace-car light bar
    const bar = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 0.3), new THREE.MeshStandardMaterial({ color: 0x222222 }));
    const la = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.26), new THREE.MeshStandardMaterial({ color: 0xffb000, emissive: 0xffa000, emissiveIntensity: 2 }));
    const lb = la.clone(); lb.material = la.material.clone();
    la.position.x = -0.3; lb.position.x = 0.3; la.position.y = lb.position.y = 0.1;
    bar.add(base, la, lb); bar.position.set(0, 1.45, -0.3);
    m.add(bar);
    m.userData.bar = [la.material, lb.material];
  }
  R.scene.add(m);
  R.cars.set(car, m);
  return m;
}

// per-frame sync of all cars
export function syncCars(R, cars, dt) {
  const cam = R.camera.position;
  R.time += dt;
  const fxAll = [];
  for (const car of cars) {
    const m = carMesh(R, car);
    if (car.hidden) { m.visible = false; continue; }
    const dist = Math.hypot(car.x - cam.x, car.z - cam.z);
    if (m.userData.helper) {
      let v = R.views.get(car); if (!v) { v = makeView(); R.views.set(car, v); }
      fillView(v, car);
      const fx = R.carsMod.updateCarMesh(m, v, dt, dist);
      if (fx && fx.length && dist < 300) for (const f of fx) fxAll.push(f);
    } else placeholderUpdate(m, car);
    if (m.userData.bar) {
      const on = Math.sin(R.time * 9) > 0;
      m.userData.bar[0].emissiveIntensity = on ? 3 : 0.2; m.userData.bar[1].emissiveIntensity = on ? 0.2 : 3;
    }
  }
  if (R.fx) { try { if (fxAll.length) R.fx.emit(fxAll); R.fx.update(dt); } catch (e) { /* effects are cosmetic */ } }
  // remove meshes of cars no longer present
  if (R.cars.size > cars.length + 1) for (const [c, m] of R.cars) if (!cars.includes(c)) { R.scene.remove(m); R.cars.delete(c); }
}

export function setStartLights(R, lit, out) {
  R.startLights.forEach((m, k) => {
    const on = !out && k < lit;
    m.emissive.setHex(on ? 0xff1a1a : 0x000000); m.color.setHex(on ? 0xff2020 : 0x220000); m.emissiveIntensity = on ? 3 : 0;
  });
}

// ---------------------------------------------------------------------------------------------
// cameras
// ---------------------------------------------------------------------------------------------
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _m = new THREE.Matrix4(), _e = new THREE.Euler(0, 0, 0, "YXZ");
export function updateCamera(R, car, dt, opts = {}) {
  const cam = R.camera, st = R.camState, mode = R.camMode;
  if (!car) return;
  const m = R.cars.get(car);
  const pts = (m && (m.userData.cam || (m.userData.dms && m.userData.dms.cam))) || {};
  const fwdX = Math.sin(car.yaw), fwdZ = Math.cos(car.yaw);
  if (m && m.userData.helper && R.carsMod.setCockpitVisible) R.carsMod.setCockpitVisible(m, mode === "cockpit");
  const portBoost = cam.aspect < 1 ? clamp((1 - cam.aspect) * 28, 0, 16) : 0;
  if (mode === "chase") {
    // lagged yaw follow, height & distance by series
    const isF = car.series === "formula";
    const dist = isF ? 7.2 : 8.2, hgt = isF ? 2.3 : 2.9;
    const vy = car.speed > 3 ? Math.atan2(car.vx || fwdX, car.vz || fwdZ) : car.yaw;
    let yd = vy - car.yaw; while (yd > Math.PI) yd -= 2 * Math.PI; while (yd < -Math.PI) yd += 2 * Math.PI;
    const target = car.speed > 3 && Math.abs(car.vf || 0) > 1 && (car.vf || 0) < 0 ? car.yaw : car.yaw + yd * 0.35;
    if (!st.init) { st.yaw = target; }
    let d = target - st.yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    st.yaw += d * Math.min(1, dt * 5.5);
    const px = car.x - Math.sin(st.yaw) * dist, pz = car.z - Math.cos(st.yaw) * dist;
    const py = car.y + hgt + Math.max(0, -car.pitch) * 2;
    if (!st.init) st.pos.set(px, py, pz);
    st.pos.x = px; st.pos.z = pz; st.pos.y += (py - st.pos.y) * Math.min(1, dt * 6);
    cam.position.copy(st.pos);
    cam.up.set(0, 1, 0);
    cam.lookAt(car.x + fwdX * 4, car.y + 1.1, car.z + fwdZ * 4);
    cam.fov = 62 + portBoost + clamp(car.speed * 3.6 - 150, 0, 200) * 0.05;
  } else if (mode === "hood" || mode === "cockpit") {
    const p = (mode === "hood" ? pts.hood : pts.cockpit) || new THREE.Vector3(0, 1, 1);
    // car frame: our pose (pitch + = nose down, roll + = right side down) == three.js YXZ euler
    _e.set(car.pitch, car.yaw, car.roll);
    _m.makeRotationFromEuler(_e);
    // eye points are in the mesh's own local frame (which equals ours after cars.js undoes the view's sign flips),
    // so they are used as-is: the stock eye then sits behind the interior's steering wheel
    _v.set(p.x, p.y, p.z).applyMatrix4(_m);
    cam.position.set(car.x + _v.x, car.y + _v.y, car.z + _v.z);
    _w.set(0, 0, 30).applyMatrix4(_m);
    cam.up.set(0, 1, 0).applyMatrix4(_m);
    cam.lookAt(cam.position.x + _w.x, cam.position.y + _w.y - (mode === "cockpit" ? 1.2 : 0.6), cam.position.z + _w.z);
    cam.fov = (mode === "cockpit" ? 70 : 66) + portBoost * 0.6;
  } else {
    // TV: nearest trackside camera ahead/behind the car, zooming with distance
    let best = null, bd = 1e9;
    for (const c of R.tvCams) {
      const d = Math.hypot(c.x - car.x, c.z - car.z);
      const sd = ((c.s - car.s) % R.T.L + R.T.L) % R.T.L;
      if (sd < 140 && d < bd) { bd = d; best = c; }
    }
    if (!best) best = R.tvCams[0];
    cam.position.set(best.x, best.y, best.z);
    cam.up.set(0, 1, 0);
    cam.lookAt(car.x, car.y + 0.8, car.z);
    const d = Math.hypot(best.x - car.x, best.z - car.z);
    cam.fov = clamp(2 * Math.atan(9 / Math.max(1, d)) * 180 / Math.PI, 7, 60);
  }
  cam.updateProjectionMatrix();
  if (R.sky) R.sky.position.copy(cam.position);
  st.init = true;
  // shadows follow the camera target
  if (R.sun) {
    R.sun.target.position.set(car.x, car.y, car.z);
    R.sun.position.set(car.x + 160, car.y + 300, car.z + 110);
  }
  void opts;
}

export function render(R) { R.renderer.render(R.scene, R.camera); }
export { wrapS };
