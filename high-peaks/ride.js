(() => {
  "use strict";
  const T = THREE,
    $ = (id) => document.getElementById(id),
    { sin, cos, PI, abs, max, min } = Math;
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(62, 1, 0.08, 850);
  const renderer = new T.WebGLRenderer({ antialias: true });
  document.body.prepend(renderer.domElement);
  function resize() {
    renderer.setPixelRatio(min(devicePixelRatio, 1.6));
    renderer.setSize(innerWidth, innerHeight);
    cam.aspect = innerWidth / innerHeight;
    cam.updateProjectionMatrix();
  }
  resize();
  onresize = () => {
    resize();
    dirty = true;
  };
  scene.fog = new T.FogExp2(0xc1daee, 0.009);
  const sun = new T.DirectionalLight(0xffefce, 2);
  sun.position.set(-40, 55, -22);
  scene.add(sun, new T.HemisphereLight(0xf3faff, 0x8997c0, 1.75));
  const world = new T.Group(),
    rider = new T.Group(),
    body = new T.Group();
  scene.add(world, rider);
  rider.add(body);
  const cube = new T.BoxGeometry(),
    ball = new T.SphereGeometry(0.5, 16, 10);
  const mats = new Map();
  function mat(color, flat = false) {
    const key = color + "-" + flat;
    if (!mats.has(key))
      mats.set(
        key,
        flat
          ? new T.MeshBasicMaterial({ color, fog: false })
          : new T.MeshStandardMaterial({
              color,
              roughness: 0.82,
              flatShading: true,
            }),
      );
    return mats.get(key);
  }
  function part(parent, geo, color, x, y, z, w, h, d, flat = false) {
    const m = new T.Mesh(geo, mat(color, flat));
    m.position.set(x, y, z);
    m.scale.set(w, h, d);
    parent.add(m);
    return m;
  }
  // Irregular boughs with snow gathered on their upper surfaces.
  let seed = 17;
  const branches = [],
    tints = [];
  for (let tier = 0; tier < 8; tier++) {
    for (let j = 0; j < 13; j++) {
      const a = ((j + rand() * 0.45) * 2 * PI) / 13 + tier * 2;
      const r = (1 - tier * 0.087) * (0.65 + rand() * 0.5),
        b = tier * 0.104;
      const point = (angle, k, h) => [cos(angle) * k, h, sin(angle) * k];
      const tip = point(a, r, b - 0.06 * rand());
      const l = point(a - 0.4, r * 0.58, b + 0.025),
        u = point(a + 0.4, r * 0.58, b + 0.025);
      const top = point(a, 0, b + 0.26);
      for (let f of [
        [l, top, tip],
        [tip, top, u],
        [l, tip, u],
      ]) {
        branches.push(...f.flat());
        const c = new T.Color(
          f.includes(top) ? (rand() > 0.43 ? 0xb7cedd : 0x285263) : 0x174555,
        );
        for (let i = 0; i < 3; i++) tints.push(c.r, c.g, c.b);
      }
    }
  }
  const pine = new T.BufferGeometry();
  pine.setAttribute("position", new T.Float32BufferAttribute(branches, 3));
  pine.setAttribute("color", new T.Float32BufferAttribute(tints, 3));
  pine.computeVertexNormals();
  const needles = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  const navy = 0x101c32,
    orange = 0xff4914,
    lime = 0xcaff45;
  // Layered ridgelines against an alpine sunrise
  const skyMap = document.createElement("canvas");
  skyMap.width = 2048;
  skyMap.height = 1024;
  const ctx = skyMap.getContext("2d");
  function rand() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  let grad = ctx.createLinearGradient(0, 0, 0, 410);
  grad.addColorStop(0, "#1673b4");
  grad.addColorStop(0.46, "#89c4ed");
  grad.addColorStop(0.74, "#ffe3bc");
  grad.addColorStop(1, "#bddbf5");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 2048, 1024);
  let halo = ctx.createRadialGradient(1300, 167, 20, 1300, 167, 285);
  halo.addColorStop(0, "#fffde5");
  halo.addColorStop(0.1, "#ffe7bbba");
  halo.addColorStop(1, "#ffd79500");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, 2048, 1024);
  for (let i = 0; i < 4; i++) {
    let h = 0;
    for (let x = 0; x < 2048; x++) {
      h = h * 0.965 + rand() * 7 - 3.5;
      let y =
        220 +
        i * 48 +
        65 * sin(x * 0.008 + i * 3) +
        24 * sin(x * 0.021 + i) +
        9 * sin(x * 0.065) +
        h;
      ctx.fillStyle = ["#9aaed1", "#758fbc", "#4b7098", "#365478"][i];
      ctx.fillRect(x, y, 1, 1024 - y);
      ctx.fillStyle = "#e2f1fc88";
      ctx.fillRect(x, y, 1, max(0, 22 + 16 * cos(x * 0.021 + i) + h - 9 * i));
    }
  }
  scene.background = new T.CanvasTexture(skyMap);
  scene.background.colorSpace = T.SRGBColorSpace;
  // Board, bindings and articulated rider
  part(rider, cube, navy, 0, 0.067, 0, 0.34, 0.085, 1.73);
  for (let s of [-1, 1]) {
    part(rider, ball, lime, 0, 0.108, s * 0.82, 0.35, 0.11, 0.45);
    part(rider, cube, navy, 0, 0.2, s * 0.32, 0.38, 0.22, 0.22);
    part(
      rider,
      ball,
      0x223451,
      0.03,
      0.48,
      s * 0.29,
      0.31,
      0.73,
      0.32,
    ).rotation.x = -s * 0.32;
  }
  part(body, ball, orange, 0, 0.98, 0, 0.55, 0.84, 0.67);
  part(body, ball, 0xb92f17, 0, 1.29, 0.03, 0.56, 0.32, 0.58);
  part(body, ball, navy, 0, 1.53, -0.05, 0.49, 0.51, 0.49);
  part(body, ball, 0x38bcea, 0.04, 1.53, -0.193, 0.49, 0.21, 0.29);
  part(body, cube, lime, 0, 1.55, 0.185, 0.21, 0.045, 0.025);
  part(body, ball, navy, 0, 1, 0.278, 0.41, 0.59, 0.23);
  part(body, cube, lime, 0, 1, 0.39, 0.18, 0.052, 0.022);
  const arms = [];
  for (let s of [-1, 1]) {
    const arm = new T.Group();
    body.add(arm);
    arms.push(arm);
    arm.position.set(s * 0.19, 1.18, -s * 0.19);
    part(arm, ball, orange, s * 0.2, -0.14, 0, 0.63, 0.248, 0.25).rotation.z =
      -s * 0.5;
    part(arm, ball, navy, s * 0.46, -0.29, 0, 0.225, 0.23, 0.24);
  }
  const shadow = part(
    scene,
    ball,
    0x7497b5,
    0,
    0.015,
    0,
    1.12,
    0.026,
    2.1,
    true,
  );
  let level = 0,
    length,
    items = [],
    mode = "menu",
    x,
    z,
    speed,
    vx,
    y,
    vy,
    elapsed,
    points,
    gates,
    spin,
    combo,
    toast,
    hit;
  const keys = {},
    routes = [...$("route").children];
  const center = (d) =>
    (7 + level * 2) * sin(d / (46 - level * 7)) + 3 * sin(d / 18);
  const slope = (d) => -0.23 * d + 1.4 * sin(d / 25);
  const height = (u, d) =>
    slope(d) + max(0, abs(u - center(d)) - 9) ** 1.28 * 0.29;
  const width = () => 3.9 - level * 0.55;
  function build() {
    world.clear();
    items = [];
    seed = 98 + level;
    length = 900 + level * 350;
    // Batch the forest, banks and markers to keep draw calls low
    const batches = new Map(),
      dummy = new T.Object3D();
    function stamp(geo, col, x, y, z, w, h, d, angle = 0) {
      const key = geo.uuid + col + ":" + Math.floor(-z / 45);
      if (!batches.has(key)) batches.set(key, { geo, col, list: [] });
      dummy.position.set(x, y, z);
      dummy.scale.set(w, h, d);
      dummy.rotation.set(angle, 0, 0);
      dummy.updateMatrix();
      batches.get(key).list.push(dummy.matrix.clone());
    }
    const pos = [],
      indices = [],
      colors = [];
    for (let j = 0; j <= (length + 170) / 3; j++) {
      let d = j * 3 - 30;
      for (let i = 0; i <= 24; i++) {
        let u = (i - 12) * 2.2,
          v = u + center(d);
        pos.push(v, height(v, d), -d);
        let shade = abs(u) < 9 ? 0.96 + rand() * 0.04 : 0.69 + rand() * 0.24;
        shade *=
          1 - 0.13 * max(0, sin(d * 0.64 + u * 0.5)) ** 6 * min(1, abs(u) / 6);
        colors.push(shade * 0.85, shade * 0.935, shade);
        let a = j * 25 + i;
        if (i && j) indices.push(a - 26, a - 25, a, a - 26, a, a - 1);
      }
      for (let side of [-1, 1]) {
        let u = center(d) + side * (10 + rand() * 11),
          base = height(u, d),
          size = 3 + rand() * 7;
        stamp(cube, 0x342d37, u, base, -d, 0.34, size * 0.52, 0.34);
        stamp(
          pine,
          0,
          u,
          base + size * 0.17,
          -d,
          size * 0.28,
          size * 0.87,
          size * 0.28,
        );
        if (j % 5 === 0) {
          let m = center(d) + side * 8.7;
          stamp(cube, navy, m, slope(d) + 0.6, -d, 0.085, 1.4, 0.085);
          stamp(cube, orange, m, slope(d) + 1.2, -d, 0.14, 0.38, 0.14);
        }
      }
    }
    const geom = new T.BufferGeometry();
    geom.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geom.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    geom.setIndex(indices);
    geom.computeVertexNormals();
    world.add(
      new T.Mesh(geom, new T.MeshBasicMaterial({ vertexColors: true })),
    );
    for (let i = 0, d = 42; d < length - 20; i++, d += 44 - level * 4) {
      let u = center(d) + sin(i * 1.7) * (2 + level),
        b = slope(d);
      items.push({ d, u, type: "gate" });
      for (let side of [-1, 1]) {
        let a = u + side * width();
        stamp(cube, navy, a, b + 1.65, -d, 0.11, 3.5, 0.11);
        stamp(cube, 0x0082d5, a + side * 0.42, b + 2.12, -d, 0.84, 2.48, 0.09);
        stamp(cube, lime, a + side * 0.42, b + 3.18, -d, 0.85, 0.25, 0.1);
      }
      let l = d + 18,
        m = center(l) + sin(i * 2) * 2;
      if (i % 3 === 0) {
        stamp(cube, orange, m, slope(l) + 0.19, -l, 4, 0.34, 4, -0.05);
        for (let k = -1; k <= 1; k++)
          stamp(
            cube,
            0xffefce,
            m + k,
            slope(l) + 0.38,
            -l,
            0.25,
            0.06,
            3.9,
            -0.05,
          );
        items.push({ d: l, u: m, type: "ramp" });
      } else {
        m += i % 2 ? 3 : -3;
        stamp(ball, 0x41526b, m, slope(l) + 0.25, -l, 2.7, 1.9, 2.35);
        stamp(ball, 0xdce9fc, m, slope(l) + 0.8, -l, 2.35, 1, 2);
        items.push({ d: l, u: m, type: "rock" });
      }
    }
    for (let s of [-1, 1])
      stamp(
        cube,
        navy,
        center(length) + s * 9,
        slope(length) + 3,
        -length,
        0.5,
        6,
        0.5,
      );
    for (let i = 0; i < 36; i++)
      for (let j = 0; j < 3; j++)
        stamp(
          cube,
          (i + j) % 2 ? navy : 0xffffff,
          center(length) - 8.75 + i * 0.5,
          slope(length) + 5 + j * 0.5,
          -length,
          0.5,
          0.5,
          0.4,
        );
    for (let { geo, col, list } of batches.values()) {
      const mesh = new T.InstancedMesh(
        geo,
        geo === pine ? needles : mat(col),
        list.length,
      );
      list.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.userData.d = -list[0].elements[14];
      world.add(mesh);
    }
  }
  let audio, wind;
  function sound() {
    if (!audio && window.AudioContext) {
      audio = new AudioContext();
      const src = audio.createBufferSource(),
        b = audio.createBuffer(1, 44100, 44100);
      for (let i = 0; i < 44100; i++)
        b.getChannelData(0)[i] = Math.random() * 2 - 1;
      src.buffer = b;
      src.loop = true;
      let filter = audio.createBiquadFilter();
      filter.frequency.value = 700;
      wind = audio.createGain();
      wind.gain.value = 0;
      src.connect(filter).connect(wind).connect(audio.destination);
      src.start();
    }
    audio?.resume();
  }
  let muted = false;
  function note(freq) {
    if (!audio || muted) return;
    const osc = audio.createOscillator(),
      gain = audio.createGain();
    osc.frequency.value = freq;
    gain.gain.value = 0.09;
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.28);
    osc.connect(gain).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + 0.3);
  }
  $("sound").onclick = () => {
    muted = !muted;
    $("sound").textContent = muted ? "SOUND OFF" : "SOUND ON";
    if (!muted) sound();
  };
  function show(state) {
    mode = state;
    let play = state === "ride";
    for (let e of ["shade", "intro", "go"]) $(e).hidden = play;
    document.querySelector("main").hidden = play;
    document.querySelector("footer").hidden = play;
    for (let e of ["pause", "hud", "touch", "flash", "bar"])
      $(e).hidden = !play;
    $("route").hidden = state === "paused";
    $("reset").hidden = state !== "paused";
    $("go").textContent =
      state === "paused"
        ? "RESUME →"
        : state === "finish"
          ? "RIDE AGAIN →"
          : "DROP IN →";
    document.querySelector("h1").innerHTML =
      state === "finish"
        ? "RUN<br> <span>DONE</span>"
        : state === "paused"
          ? "PAUSED"
          : "HIGH<br> <span>PEAKS</span>";
    $("intro").textContent =
      state === "finish"
        ? elapsed.toFixed(2) +
          " s  /  " +
          gates +
          " gates  /  " +
          points +
          " points including time bonus"
        : "Carve through the blue gates. Launch off orange jumps and steer in the air to spin. Dodge the rocks.";
    let best = 0;
    try {
      best = localStorage.getItem("high-peaks-" + level) || 0;
    } catch {}
    $("best").textContent = length + " m   /   Best score   " + best;
    Object.keys(keys).forEach((k) => (keys[k] = false));
  }
  function reset() {
    x = z = vx = y = vy = elapsed = points = gates = spin = toast = hit = 0;
    combo = 1;
    speed = 9;
    items.forEach((i) => (i.done = false));
    $("flash").textContent = "";
  }
  function select(i) {
    level = i;
    dirty = true;
    routes.forEach((b, n) => b.setAttribute("aria-pressed", i === n));
    world.children.forEach((o) => {
      if (o.isInstancedMesh) o.dispose();
      else {
        o.geometry.dispose();
        o.material.dispose();
      }
    });
    build();
    reset();
    show("menu");
  }
  routes.forEach((b, i) => (b.onclick = () => select(i)));
  function start() {
    sound();
    if (mode !== "paused") reset();
    show("ride");
  }
  function pause() {
    if (mode === "ride") show("paused");
    else if (mode === "paused") start();
  }
  $("go").onclick = start;
  $("reset").onclick = () => {
    reset();
    start();
  };
  $("pause").onclick = pause;
  onblur = () => {
    if (mode === "ride") pause();
  };
  function down(k) {
    if (mode === "ride" && k === "Space" && !keys[k] && y === 0) {
      vy = 5.8;
      note(330);
    }
    keys[k] = true;
  }
  onkeydown = (e) => {
    if (
      [
        "Space",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
        "KeyA",
        "KeyD",
        "KeyS",
        "KeyP",
        "Escape",
        "Enter",
      ].includes(e.code)
    ) {
      if (
        mode !== "ride" &&
        e.target.tagName === "BUTTON" &&
        ["Enter", "Space"].includes(e.code)
      )
        return;
      e.preventDefault();
      if (e.repeat) return;
      if (["KeyP", "Escape"].includes(e.code)) pause();
      else if (mode !== "ride" && ["Enter", "Space"].includes(e.code)) start();
      else down(e.code);
    }
  };
  onkeyup = (e) => (keys[e.code] = false);
  for (let b of document.querySelectorAll("[data-key]")) {
    b.onpointerdown = (e) => {
      b.setPointerCapture(e.pointerId);
      down(b.dataset.key);
    };
    b.onlostpointercapture =
      b.onpointerup =
      b.onpointercancel =
        () => (keys[b.dataset.key] = false);
  }
  function flash(msg, hz) {
    $("flash").textContent = msg;
    toast = 1;
    note(hz);
  }
  function crash() {
    if (hit > 0) return;
    hit = 0.8;
    speed = max(6, speed * 0.46);
    combo = 1;
    flash("WIPEOUT", 98);
  }
  function tick(dt) {
    elapsed += dt;
    toast -= dt;
    hit -= dt;
    if (toast < 0) $("flash").textContent = "";
    const steer =
      Number(keys.ArrowRight || keys.KeyD || 0) -
      Number(keys.ArrowLeft || keys.KeyA || 0);
    speed +=
      ((keys.ArrowDown || keys.KeyS ? 8 : 25 + level * 3) - speed) * dt * 0.66;
    vx += (steer * 14 - vx) * dt * (y > 0 ? 2 : 6);
    x += vx * dt;
    z += speed * dt;
    let diff = x - center(z);
    if (abs(diff) > 9) {
      x = center(z) + Math.sign(diff) * 9;
      vx = -Math.sign(diff) * 4;
      crash();
    }
    if (y > 0 || vy > 0) {
      spin += steer * dt * 6.6;
      vy -= 13 * dt;
      y = max(0, y + vy * dt);
      if (!y) {
        let turns = Math.floor((abs(spin) + 0.8) / PI);
        if (turns) {
          points += turns * 150;
          flash(turns * 180 + "°  +" + turns * 150, 740);
        }
        spin = vy = 0;
      }
    }
    for (let i of items) {
      if (i.done || i.d > z) continue;
      i.done = true;
      const delta = abs(x - i.u);
      if (i.type === "gate") {
        if (delta < width()) {
          gates++;
          points += 100 * combo;
          flash("GATE  +" + 100 * combo, 440 + combo * 66);
          combo = min(5, combo + 1);
        } else {
          combo = 1;
          flash("MISSED", 160);
        }
      }
      if (i.type === "ramp" && delta < 2 && y < 0.5) {
        vy = 9.5;
        flash("AIR!", 550);
      }
      if (i.type === "rock" && delta < 1.42 && y < 1.05) crash();
    }
    $("stats").innerHTML =
      Math.round(speed * 3.6) +
      " KM/H<br>" +
      elapsed.toFixed(1) +
      " s · " +
      max(0, Math.round(length - z)) +
      " m";
    $("score").textContent = points + " ×" + combo;
    $("bar").style.width = min(100, (z / length) * 100) + "%";
    if (z >= length) {
      points += max(0, Math.round((length / 13 - elapsed) * 45));
      const k = "high-peaks-" + level;
      try {
        localStorage.setItem(
          k,
          max(points, Number(localStorage.getItem(k) || 0)),
        );
      } catch {}
      note(880);
      show("finish");
    }
  }
  // A spray of powder follows the trailing edge of the board.
  const powder = new T.BufferGeometry(),
    drops = new Float32Array(240);
  powder.setAttribute("position", new T.BufferAttribute(drops, 3));
  const spray = new T.Points(
    powder,
    new T.PointsMaterial({
      color: 0xffffff,
      size: 0.085,
      transparent: true,
      opacity: 0.85,
    }),
  );
  spray.frustumCulled = false;
  scene.add(spray);
  function view() {
    const menu = mode === "menu" || mode === "finish",
      h = slope(z),
      air = min(y, 1);
    rider.position.set(x, h + y + 0.04, -z);
    rider.rotation.order = "YXZ";
    rider.rotation.set(
      -0.23 + 0.056 * cos(z / 25) + air * 0.3,
      -vx * 0.031 + spin + (menu ? 1.32 : 0.36),
      -vx * 0.022,
    );
    body.rotation.y = -0.38;
    body.rotation.z = hit > 0 ? 0.62 : -vx * 0.016;
    arms.forEach(
      (a, i) => (a.rotation.z = (i ? 1 : -1) * (air * 0.83 + abs(vx) * 0.019)),
    );
    shadow.position.set(x, h + 0.05, -z);
    shadow.rotation.x = -0.23 + 0.056 * cos(z / 25);
    shadow.scale.x = 1.14 - air * 0.55;
    spray.visible = mode === "ride" && y < 0.2;
    for (let i = 0; i < 80; i++) {
      let f = (i / 80 + elapsed * 1.5) % 1;
      drops.set(
        [
          x + f * (sin(i * 171) * 0.92 - vx * 0.15),
          h + 0.12 + f * (1.2 + cos(i * 46) * 0.72),
          -z + f * 3.6,
        ],
        i * 3,
      );
    }
    powder.attributes.position.needsUpdate = true;
    cam.position.set(
      x - vx * 0.08 + (menu ? -0.6 : 0),
      h + (menu ? 2.15 : 3.45) + y * 0.38,
      -z + (menu ? 3.4 : 5.75),
    );
    cam.lookAt(
      x + (menu ? (innerWidth < 700 ? -0.72 : -2.1) : vx * 0.12),
      h + (menu ? 0.4 : -1.15) + y * 0.22,
      -z - (menu ? 1 : 6),
    );
    cam.rotation.z -= vx * 0.003;
    if (wind)
      wind.gain.value =
        muted || mode !== "ride" ? 0 : speed * 0.002 + abs(vx) * 0.003;
    for (const m of world.children)
      if (m.isInstancedMesh)
        m.visible = m.userData.d >= z - 55 && m.userData.d < z + 240;
    renderer.render(scene, cam);
  }
  let last = performance.now(),
    lastMode,
    dirty = true;
  select(0);
  function frame(now) {
    if (mode !== "ride" && lastMode === mode && !dirty) {
      last = now;
      requestAnimationFrame(frame);
      return;
    }
    lastMode = mode;
    dirty = false;
    const dt = min(0.2, (now - last) / 1000);
    last = now;
    if (mode === "ride")
      for (let i = 0; i < 8 && mode === "ride"; i++) tick(dt / 8);
    view();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
