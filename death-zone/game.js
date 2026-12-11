import * as THREE from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/jsm/loaders/GLTFLoader.js';
import { mergeBufferGeometries } from '../vendor/jsm/utils/BufferGeometryUtils.js';

const $ = (id) => document.getElementById(id);
const canvas = $('mountain');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 0.72));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = false;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x10243a);
scene.fog = new THREE.Fog(0x9db4bf, 45, 205);
const camera = new THREE.PerspectiveCamera(54, innerWidth / innerHeight, 0.1, 500);
scene.add(new THREE.HemisphereLight(0xd7e9f4, 0x61717c, 1.35));
const sun = new THREE.DirectionalLight(0xffe6c6, 1.9);
sun.position.set(-35, 48, -22);
scene.add(sun);

const mat = (color) => new THREE.MeshLambertMaterial({ color, flatShading: true });
const snow = mat(0xe4edf0), brightSnow = mat(0xf5f8f6), blueIce = mat(0x9fc3d0), shadowIce = mat(0x7897a7), rock = mat(0x687985), darkRock = mat(0x45535e), ropeMat = new THREE.MeshStandardMaterial({ color: 0xe7bd70, roughness: 0.65 });
const box = (w, h, d, material) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.castShadow = true; mesh.receiveShadow = true; return mesh;
};
const makePeak = (x, y, z, radius, height, material) => {
  const peak = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 5), material);
  peak.position.set(x, y + height / 2, z); peak.rotation.y = Math.PI / 5; peak.castShadow = true; scene.add(peak);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.34, height * 0.34, 5), brightSnow);
  cap.position.set(x - radius * 0.05, y + height * 0.87, z); cap.rotation.y = Math.PI / 5; scene.add(cap);
};

function routeX(progress) { return Math.sin(progress * 0.024) * 7 + Math.sin(progress * 0.052) * 2.1; }
function elevation(progress) { return 1.4 + Math.max(0, progress) * 0.19; }

// A broad, triangulated ridge keeps the route legible against a proper mountain silhouette.
{
  const positions = [], indices = [];
  const cols = 30, rows = 90, xMin = -67, xMax = 67, zMin = -15, zMax = 470;
  for (let j = 0; j <= rows; j++) {
    const z = zMin + (zMax - zMin) * j / rows;
    for (let i = 0; i <= cols; i++) {
      const x = xMin + (xMax - xMin) * i / cols;
      const base = elevation(z) - Math.abs(x - routeX(z)) * 0.49;
      positions.push(x, base, z);
      if (j < rows && i < cols) {
        const a = j * (cols + 1) + i, b = a + cols + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices); geo.computeVertexNormals();
  const ridge = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0xc3d1d4, flatShading: true, side: THREE.DoubleSide }));
  ridge.receiveShadow = true; scene.add(ridge);
}
for (let i = 0; i < 13; i++) {
  const z = -5 + i * 36;
  makePeak(-57 - (i % 3) * 10, elevation(z) - 1, z, 28 + (i % 4) * 8, 36 + (i % 5) * 12, i % 2 ? rock : shadowIce);
  makePeak(58 + (i % 4) * 8, elevation(z) - 4, z + 16, 29 + (i % 3) * 10, 38 + (i % 4) * 10, i % 2 ? shadowIce : rock);
}
for (let i = 0; i < 33; i++) {
  const z = i * 13.5;
  for (const side of [-1, 1]) {
    const x = side * (11 + (i % 4) * 2.5);
    const material = i % 3 ? snow : brightSnow;
    const ledge = box(1.2 + i % 3, 0.7 + i % 2 * 0.5, 2 + i % 4, material);
    ledge.position.set(x, elevation(z) - Math.abs(x) * 0.18, z); ledge.rotation.z = side * 0.11; scene.add(ledge);
    if (i % 2 === 0) {
      const shard = new THREE.Mesh(new THREE.ConeGeometry(1.1, 4 + i % 4, 5), blueIce);
      shard.position.set(x + side * 1.2, elevation(z) + 1, z + 2); shard.rotation.z = side * 0.24; scene.add(shard);
    }
  }
}

// Climbable trail is a ribbon that follows the changing ridge.
{
  const positions = [], indices = [], steps = 228;
  for (let i = 0; i <= steps; i++) {
    const p = -14 + i * 2.1, x = routeX(p), y = elevation(p) + 0.12;
    positions.push(x - 5.2, y, p, x + 5.2, y, p);
    if (i < steps) {
      const a = i * 2, b = a + 2;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices); geo.computeVertexNormals();
  const trail = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0xf0f4f2, flatShading: true, side: THREE.DoubleSide }));
  trail.receiveShadow = true; scene.add(trail);
  for (const p of [74, 157, 250, 350, 396]) {
    const marker = box(9.7, 0.07, 5, mat(0x83aebd));
    marker.position.set(routeX(p), elevation(p) + 0.22, p); marker.rotation.y = Math.atan2(routeX(p + 1) - routeX(p - 1), 2); scene.add(marker);
  }
}

function makeClimber(color, packColor, name) {
  const group = new THREE.Group();
  const jacket = mat(color), pack = mat(packColor), pants = mat(0x263b4a), skin = mat(0xe7bd9b), visor = mat(0x263e50, 0.34);
  const parts = [];
  const addPart = (mesh) => { parts.push(mesh); return mesh; };
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.59, 1.38, 6), jacket);
  body.position.y = 1.65; addPart(body);
  const packMesh = box(0.68, 0.85, 0.42, pack); packMesh.position.set(0, 1.77, -0.5); addPart(packMesh);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 7, 5), skin);
  head.position.y = 2.65; addPart(head);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.46, 7, 4, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(color));
  helmet.position.y = 2.79; addPart(helmet);
  const face = box(0.48, 0.17, 0.1, visor); face.position.set(0, 2.57, 0.36); addPart(face);
  for (const side of [-1, 1]) {
    const leg = box(0.36, 0.83, 0.43, pants); leg.position.set(side * 0.23, 0.55, 0.02); addPart(leg);
    const boot = box(0.38, 0.2, 0.55, darkRock); boot.position.set(side * 0.23, 0.11, 0.1); addPart(boot);
    const arm = box(0.28, 0.96, 0.31, jacket); arm.position.set(side * 0.68, 1.7, 0.1); arm.rotation.z = side * -0.12; addPart(arm);
    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.2, 5, 4), pack); glove.position.set(side * 0.7, 1.2, 0.12); addPart(glove);
  }
  const geometries = parts.map((part) => {
    part.updateMatrix();
    const geometry = part.geometry.clone().applyMatrix4(part.matrix);
    const colorAttribute = new Float32Array(geometry.getAttribute('position').count * 3);
    for (let i = 0; i < colorAttribute.length; i += 3) part.material.color.toArray(colorAttribute, i);
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colorAttribute, 3));
    part.geometry.dispose(); part.material.dispose();
    return geometry;
  });
  const climberMesh = new THREE.Mesh(mergeBufferGeometries(geometries), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  geometries.forEach((geometry) => geometry.dispose());
  climberMesh.castShadow = false; group.add(climberMesh);
  group.userData.name = name;
  return group;
}

const climbers = [
  { name: 'YOU', color: 0xcf4b45, pack: 0xb94a40, offset: 0, progress: 0, oxygen: 100, group: makeClimber(0xc74540, 0x6d3337, 'YOU') },
  { name: 'MARA', color: 0xd7a637, pack: 0x94742b, offset: -4.4, progress: -4.4, oxygen: 100, group: makeClimber(0xe1b63c, 0x8c6b27, 'MARA') },
  { name: 'KIT', color: 0x397bb5, pack: 0x294e6b, offset: -8.8, progress: -8.8, oxygen: 100, group: makeClimber(0x397bb5, 0x294e6b, 'KIT') }
];
climbers.forEach((c) => scene.add(c.group));

const ropes = [];
for (let i = 0; i < 2; i++) {
  const geometry = new THREE.BufferGeometry();
  geometry.setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const line = new THREE.Line(geometry, ropeMat);
  line.frustumCulled = false; scene.add(line); ropes.push(line);
}

const camps = [
  { progress: 0, name: 'BASE CAMP', altitude: 5364, refill: 0 },
  { progress: 92, name: 'CAMP 2', altitude: 6075, refill: 20 },
  { progress: 184, name: 'CAMP 3', altitude: 6786, refill: 20 },
  { progress: 282, name: 'DEATH ZONE', altitude: 7500, refill: 20 },
  { progress: 440, name: 'EVEREST SUMMIT', altitude: 8849, refill: 0 }
];
const bottleProps = [];
for (const camp of camps.slice(1, 4)) {
  const x = routeX(camp.progress) + 8, y = elevation(camp.progress), z = camp.progress;
  const platform = box(8, 0.6, 7, mat(0xd7e3e3));
  platform.position.set(x + 2.6, y - 0.35, z); scene.add(platform);
  const tent = new THREE.Mesh(new THREE.ConeGeometry(2.2, 2.5, 4), mat(camp.progress === 282 ? 0xb4544d : 0xe08c47));
  tent.position.set(x + 2.6, y + 1.05, z); tent.rotation.y = Math.PI / 4; tent.castShadow = true; scene.add(tent);
  const flag = box(0.12, 4, 0.12, mat(0x3c5965)); flag.position.set(x - 1.1, y + 1.4, z - 1); scene.add(flag);
  const pennant = new THREE.Mesh(new THREE.BufferGeometry(), mat(0xc94940));
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.Float32BufferAttribute([0, 3.2, 0, 1.4, 2.7, 0, 0, 2.2, 0], 3)); pg.setIndex([0,1,2]); pg.computeVertexNormals();
  pennant.geometry.dispose(); pennant.geometry = pg; pennant.position.set(x - 1.1, y - 0.6, z - 1); pennant.material.side = THREE.DoubleSide; scene.add(pennant);
  const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 1.8, 6), mat(0x9fe0d1));
  bottle.position.set(x + 1, y + 0.85, z + 1.8); bottle.castShadow = true; scene.add(bottle);
  bottleProps.push(bottle);
}

function mergeStaticGeometry() {
  scene.updateMatrixWorld(true);
  const batches = new Map();
  for (const object of [...scene.children]) {
    if (!object.isMesh) continue;
    const material = object.material;
    if (Array.isArray(material)) continue;
    const geometry = object.geometry.clone();
    geometry.applyMatrix4(object.matrixWorld);
    const key = `${material.type}:${material.color?.getHex()}:${material.side}:${material.flatShading}`;
    const bucket = batches.get(key) || { material, geometries: [] };
    bucket.geometries.push(geometry);
    batches.set(key, bucket);
    scene.remove(object);
  }
  for (const { material, geometries } of batches.values()) {
    const geometry = mergeBufferGeometries(geometries);
    geometries.forEach((part) => part.dispose());
    if (!geometry) throw new Error('Unable to combine static mountain geometry.');
    geometry.computeBoundingSphere();
    scene.add(new THREE.Mesh(geometry, material));
  }
}
mergeStaticGeometry();

// Snow flecks add scale without obscuring the route.
const flakeGeometry = new THREE.BufferGeometry(), flakes = new Float32Array(320 * 3);
for (let i = 0; i < 320; i++) { flakes[i * 3] = (Math.random() - 0.5) * 90; flakes[i * 3 + 1] = Math.random() * 55 + 4; flakes[i * 3 + 2] = Math.random() * 115 - 20; }
flakeGeometry.setAttribute('position', new THREE.BufferAttribute(flakes, 3));
scene.add(new THREE.Points(flakeGeometry, new THREE.PointsMaterial({ color: 0xe9f3f5, size: 0.12, transparent: true, opacity: 0.72 })));

// Personal visions: none of these objects enter the shared scene except for the affected climber.
const hallucinations = new THREE.Group();
hallucinations.visible = false;
new GLTFLoader().load('./assets/yeti-couch.glb', (gltf) => {
  const model = gltf.scene;
  model.position.set(routeX(210) + 10, elevation(210), 210);
  model.scale.setScalar(0.92);
  model.traverse((object) => {
    if (object.isMesh) { object.castShadow = true; object.receiveShadow = true; }
  });
  hallucinations.add(model);
}, undefined, (error) => {
  console.error('Unable to load the Blender hallucination model.', error);
});
const fake = makeClimber(0x7d4ca1, 0x522d77, 'VISION');
fake.scale.setScalar(1.06); fake.position.set(routeX(338) - 9, elevation(338), 338); hallucinations.add(fake);
scene.add(hallucinations);

const game = { active: false, paused: false, over: false, progress: 0, lateral: 0, oxygen: 100, bottles: 2, checkpoint: 0, slip: 0, brace: 0, edgeTime: 0, slipCooldown: 0, hallucinationTimer: 0, lastSaved: 0, time: 0 };
const keys = new Set();
let alertTimer = 0, lastTime = performance.now();
let audioContext = null, windFilter = null, windGain = null;

function startWind() {
  if (!window.AudioContext || audioContext) return;
  audioContext = new AudioContext();
  const buffer = audioContext.createBuffer(1, audioContext.sampleRate * 3, audioContext.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * 0.22;
  const source = audioContext.createBufferSource();
  source.buffer = buffer; source.loop = true;
  windFilter = audioContext.createBiquadFilter(); windFilter.type = 'lowpass'; windFilter.frequency.value = 820;
  windGain = audioContext.createGain(); windGain.gain.value = 0.055;
  source.connect(windFilter); windFilter.connect(windGain); windGain.connect(audioContext.destination); source.start();
}

function muffleWind() {
  if (!audioContext || !windFilter || !windGain) return;
  const now = audioContext.currentTime;
  windFilter.frequency.setTargetAtTime(game.oxygen < 25 ? 190 : game.oxygen < 42 ? 340 : 820, now, 0.55);
  windGain.gain.setTargetAtTime(game.oxygen < 25 ? 0.095 : 0.055, now, 0.4);
}

function savedCheckpoint() {
  try { return Math.max(0, Math.min(3, Number(localStorage.getItem('death-zone-checkpoint')) || 0)); } catch (_) { return 0; }
}
function saveCheckpoint(index) {
  game.checkpoint = index;
  try { localStorage.setItem('death-zone-checkpoint', String(index)); } catch (_) {}
}
function showAlert(message, seconds = 2.7) {
  $('alert').textContent = message; $('alert').classList.add('show'); alertTimer = seconds;
}
function setTeamPositions(dt) {
  const you = climbers[0];
  for (let i = 1; i < climbers.length; i++) {
    const teammate = climbers[i], target = you.progress + teammate.offset;
    const difference = target - teammate.progress;
    teammate.progress += THREE.MathUtils.clamp(difference, -1.5 * dt, 2.15 * dt);
  }
  for (let i = 0; i < climbers.length; i++) {
    const c = climbers[i], p = c.progress, lateral = i === 0 ? game.lateral : game.lateral * 0.72;
    const x = routeX(p) + lateral, y = elevation(p), z = p;
    c.group.position.set(x, y, z);
    c.group.rotation.y = Math.atan2(routeX(p + 1) - routeX(p - 1), 2);
    c.group.position.y += Math.sin(game.time * 4 + i) * 0.035;
  }
  for (let i = 0; i < ropes.length; i++) {
    const a = climbers[i].group.position, b = climbers[i + 1].group.position;
    const middle = new THREE.Vector3((a.x + b.x) / 2, (a.y + b.y) / 2 + 1.5, (a.z + b.z) / 2);
    ropes[i].geometry.setFromPoints([new THREE.Vector3(a.x, a.y + 2, a.z), middle, new THREE.Vector3(b.x, b.y + 2, b.z)]);
    ropes[i].geometry.computeBoundingSphere();
  }
}

function startExpedition(fresh = false) {
  startWind();
  if (fresh) { try { localStorage.removeItem('death-zone-checkpoint'); } catch (_) {} }
  game.checkpoint = fresh ? 0 : savedCheckpoint();
  game.progress = camps[game.checkpoint].progress;
  game.lateral = 0; game.oxygen = 100; game.bottles = 2; game.slip = 0; game.brace = 0; game.edgeTime = 0; game.slipCooldown = 0; game.over = false; game.active = true; game.paused = false; game.time = 0;
  climbers.forEach((c) => { c.progress = game.progress + c.offset; c.oxygen = 100; c.group.visible = true; });
  $('start-screen').classList.add('hidden'); $('result-screen').classList.add('hidden'); $('pause-chip').classList.add('hidden');
  showAlert(game.checkpoint ? `RESUMING AT ${camps[game.checkpoint].name}` : 'THE ROPE IS TIED. STAY TOGETHER.', 3);
  setTeamPositions(0);
}

function finish(won, message) {
  game.active = false; game.over = true; $('result-screen').classList.remove('hidden');
  $('result-kicker').textContent = won ? 'THE WHOLE TEAM MADE IT' : 'EXPEDITION LOST';
  $('result-title').textContent = won ? 'SUMMIT REACHED' : 'THE MOUNTAIN WINS';
  $('result-copy').textContent = message;
  $('result-button').querySelector('span').textContent = won ? 'CLIMB AGAIN' : 'TRY AGAIN';
  if (won) { try { localStorage.removeItem('death-zone-checkpoint'); } catch (_) {} }
}

function useOxygen() {
  if (!game.active || game.paused) return;
  if (!game.bottles) { showAlert('NO BOTTLES LEFT — REACH THE NEXT CAMP', 2); return; }
  if (game.oxygen > 85) { showAlert('SAVE IT FOR THE THIN AIR', 1.7); return; }
  game.bottles--; game.oxygen = Math.min(100, game.oxygen + 42);
  climbers.forEach(c => c.oxygen = Math.min(100, c.oxygen + 42));
  showAlert('OXYGEN BOTTLE USED · +42%', 2);
}

function togglePause() {
  if (!game.active) return;
  game.paused = !game.paused;
  $('pause-chip').classList.toggle('hidden', !game.paused);
  $('pause-button').textContent = game.paused ? '▶' : 'Ⅱ';
}

function update(dt) {
  game.time += dt;
  if (alertTimer > 0) { alertTimer -= dt; if (alertTimer <= 0) $('alert').classList.remove('show'); }
  game.slipCooldown = Math.max(0, game.slipCooldown - dt);
  if (!game.active || game.paused) return;

  const moving = keys.has('w') || keys.has('arrowup');
  const grip = keys.has(' ') || keys.has('space');
  const bracing = keys.has('shift');
  const left = keys.has('a') || keys.has('arrowleft'), right = keys.has('d') || keys.has('arrowright');
  const altitudeFraction = Math.min(1, game.progress / 440);
  let speed = moving ? (grip ? 2.2 : 2.55) : 0;
  const firstGap = Math.max(0, game.progress - climbers[1].progress - 4.4);
  const secondGap = Math.max(0, climbers[1].progress - climbers[2].progress - 4.4);
  const tension = Math.min(1, Math.max(firstGap, secondGap) / 5.2);
  if (tension > 0.82) speed *= 0.46;
  const steep = [116, 218, 325, 382].some(p => Math.abs(game.progress + speed * dt - p) < 10);
  if (steep && moving && !grip) speed *= 0.55;
  if (moving && game.progress < 440 && game.slip <= 0) game.progress = Math.min(440, game.progress + speed * dt);
  if (left !== right) game.lateral = THREE.MathUtils.clamp(game.lateral + (right ? 1 : -1) * 5.1 * dt, -9, 9);
  if (Math.abs(game.lateral) > 5.9) game.edgeTime += dt; else game.edgeTime = Math.max(0, game.edgeTime - dt * 1.6);

  // Altitude and movement both cost oxygen; resting still consumes a little.
  const drain = moving ? 0.62 + altitudeFraction * 0.72 : 0.17 + altitudeFraction * 0.24;
  game.oxygen = Math.max(0, game.oxygen - drain * dt);
  climbers.forEach(c => c.oxygen = Math.max(0, c.oxygen - drain * dt));
  climbers[0].oxygen = game.oxygen;
  const critical = game.oxygen < 20;
  $('vignette').classList.toggle('low', game.oxygen < 40);
  document.querySelector('.game-shell').classList.toggle('distorted', game.oxygen < 28);
  $('hallucination-tag').classList.toggle('visible', game.oxygen < 34);
  hallucinations.visible = game.oxygen < 29;
  if (game.oxygen < 34) {
    game.hallucinationTimer -= dt;
    if (game.hallucinationTimer <= 0) {
      showAlert(game.oxygen < 20 ? 'YOU HEAR MARA CALLING FROM THE RIDGE…' : 'THERE IS A PATH WHERE THERE IS NO PATH.', 3.4);
      game.hallucinationTimer = 15 + Math.random() * 9;
    }
  }

  // Ice bands can trigger a team slide. A sustained brace arrests it before the lip.
  const icy = [74, 157, 250, 350, 396].some(p => Math.abs(game.progress - p) < 3.2);
  if (icy && moving && !grip && game.slip <= 0 && game.slipCooldown <= 0 && Math.random() < dt * 0.24) {
    game.slip = 4.5; game.brace = 0; showAlert('ICE! THE ROPE IS LOADING — BRACE!', 2.5);
    $('slip-banner').classList.add('show');
  }
  if (game.slip > 0) {
    game.slip -= dt;
    game.progress = Math.max(camps[Math.max(0, game.checkpoint)].progress, game.progress - (bracing ? 0.38 : 1.8) * dt);
    if (bracing) game.brace += dt * (0.9 + (climbers[1].oxygen > 15 ? 0.18 : 0));
    else game.brace = Math.max(0, game.brace - dt * 0.1);
    $('slip-fill').style.width = `${Math.min(100, game.brace / 1.05 * 100)}%`;
    if (game.brace >= 1.05) {
      game.slip = 0; game.slipCooldown = 11; $('slip-banner').classList.remove('show'); game.lateral *= 0.65;
      showAlert('FALL ARRESTED · THE ROPE HELD', 2.4);
    } else if (game.slip <= 0) {
      $('slip-banner').classList.remove('show');
      finish(false, 'The fall dragged the whole rope team off the ridge. Your last safe camp is saved for the next expedition.');
    }
  } else if (game.edgeTime > 3.4) {
    finish(false, 'You stepped beyond the ridge and took the entire team with you. The rope cannot save a team that leaves the route.');
  } else if (critical) {
    if (climbers.every(c => c.oxygen <= 0)) finish(false, 'The entire rope team ran out of oxygen above the clouds. Nobody could bring the others back.');
  }

  for (let i = 1; i < camps.length; i++) {
    if (game.progress >= camps[i].progress && game.checkpoint < i && i < camps.length - 1) {
      saveCheckpoint(i); game.oxygen = Math.min(100, game.oxygen + camps[i].refill);
      game.bottles = Math.min(4, game.bottles + 1);
      climbers.forEach(c => { c.oxygen = Math.min(100, c.oxygen + camps[i].refill); c.progress = Math.max(c.progress, game.progress + c.offset); });
      showAlert(`${camps[i].name} REACHED · CHECKPOINT SAVED · O₂ +${camps[i].refill}%`, 4);
    }
  }
  if (game.progress >= 440 && climbers[2].progress >= 431) {
    finish(true, 'All three climbers stand together on the highest point on Earth. 8,849 metres. One rope. Nobody left behind.');
  }
  setTeamPositions(dt);
  updateHud(tension, grip, bracing);
}

function updateHud(tension, grip, bracing) {
  const altitude = Math.round(5364 + game.progress * (3485 / 440));
  const camp = [...camps].reverse().find(c => game.progress >= c.progress) || camps[0];
  $('camp-name').textContent = camp.name;
  $('altitude').textContent = `${altitude.toLocaleString()} m`;
  $('hud-altitude').innerHTML = `${altitude.toLocaleString()} <small>M</small>`;
  $('oxygen-value').textContent = Math.ceil(game.oxygen);
  $('oxygen-fill').style.width = `${game.oxygen}%`;
  $('oxygen-fill').style.background = game.oxygen < 24 ? '#ea8276' : game.oxygen < 45 ? '#e5c27c' : '#7fd5cf';
  $('oxygen-value').style.color = game.oxygen < 24 ? '#ff9b8b' : '#f2fbfb';
  $('bottle-count').textContent = String(game.bottles).padStart(2, '0');
  for (let i = 0; i < climbers.length; i++) {
    const id = ['you', 'mara', 'kit'][i], c = climbers[i], oxygen = i === 0 ? game.oxygen : c.oxygen;
    $(`${id}-o2`).textContent = Math.ceil(oxygen);
    $(`${id}-bar`).style.width = `${oxygen}%`;
    $(`${id}-bar`).style.background = oxygen < 25 ? '#e7857a' : oxygen < 45 ? '#e2c079' : '#8adbe1';
  }
  const teamHallucinating = game.oxygen < 34;
  for (const id of ['mara', 'kit']) {
    $(`${id}-note`).textContent = teamHallucinating ? 'PERCEPTION UNSTABLE' : 'ROPE PARTNER';
    document.querySelector(`[data-member="${id}"]`).classList.toggle('hallucinating', teamHallucinating);
  }
  const percent = Math.floor(game.progress / 440 * 100);
  $('route-progress').textContent = `${String(percent).padStart(2, '0')}%`;
  $('route-fill').style.width = `${percent}%`;
  const tensionPercent = Math.min(100, Math.round(tension * 100));
  $('rope-fill').style.width = `${tensionPercent}%`;
  $('rope-label').textContent = tension > 0.72 ? 'TAUT' : tension > 0.25 ? 'LOADED' : 'SLACK';
  $('team-callout').textContent = tension > 0.72 ? 'Stay close — rope is taut' : game.slip > 0 ? 'Team is sliding!' : teamHallucinating ? 'Mara seems disoriented' : 'Rope is secure';
  $('grip-status').textContent = game.slip > 0 ? (bracing ? 'BRACING' : 'SLIPPING') : grip ? 'ANCHORED' : 'READY';
  muffleWind();
}

function render() {
  const p = climbers[0].progress, x = routeX(p) + game.lateral, y = elevation(p);
  const target = new THREE.Vector3(routeX(p + 10), elevation(p + 10) + 2.2, p + 11);
  const desired = new THREE.Vector3(x - routeX(p + 8) * 0.4, y + 10.5, p - 20);
  camera.position.lerp(desired, 0.075);
  camera.lookAt(target);
  scene.fog.near = Math.max(34, 52 - (game.oxygen < 30 ? 11 : 0));
  scene.fog.far = game.oxygen < 30 ? 128 : 205;
  renderer.render(scene, camera);
}

function frame(now) {
  const dt = Math.min(0.33, (now - lastTime) / 1000); lastTime = now;
  update(dt); render(); requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function resize() {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 0.72));
}
window.addEventListener('resize', resize);
window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key) || key === 'shift') event.preventDefault();
  if (key === 'escape') togglePause();
  if (key === 'e' && !event.repeat) useOxygen();
  keys.add(key);
});
window.addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());
document.addEventListener('visibilitychange', () => { if (document.hidden && game.active && !game.paused) togglePause(); });

$('start-button').addEventListener('click', () => startExpedition(false));
$('new-expedition').addEventListener('click', () => startExpedition(true));
$('result-button').addEventListener('click', () => startExpedition(false));
$('pause-button').addEventListener('click', togglePause);
$('touch-oxygen').addEventListener('click', useOxygen);
document.querySelectorAll('[data-control]').forEach((button) => {
  const key = button.dataset.control;
  button.addEventListener('pointerdown', (event) => { event.preventDefault(); button.setPointerCapture(event.pointerId); keys.add(key); });
  const release = () => keys.delete(key);
  button.addEventListener('pointerup', release); button.addEventListener('pointercancel', release); button.addEventListener('lostpointercapture', release);
});

const resumeAt = savedCheckpoint();
if (resumeAt) {
  $('start-button').querySelector('span').textContent = `RESUME AT ${camps[resumeAt].name}`;
} else {
  $('new-expedition').classList.add('hidden');
}
setTeamPositions(0);
updateHud(0, false, false);
