"use strict";

// The command demo shares the landing page's colors, additive light sprites and motion preference.
function neuralField() {
  const view = $("#mind"),
    g = view.getContext("2d");
  const progress = $("#progress"),
    phase = $("#phase"),
    fx = $("#fx");
  const stages = {
    ask: ["Reading your question", "Connecting ideas", "Shaping a reply"],
    story: ["Reading the brief", "Finding a story", "Pitching the film"],
    warp: ["Leaving orbit", "In transit", "Arriving"],
  };
  let w,
    h,
    frameId,
    lastDraw = 0,
    small = false,
    job = null,
    hit = -1000,
    audio;
  const mesh = Array.from({ length: 210 }, (_, i) => {
    const y = (2 * (i + 0.5)) / 210 - 1,
      a = i * 2.399963,
      r = Math.sqrt(1 - y * y);
    return { x: cos(a) * r, y, z: sin(a) * r, links: [] };
  });
  // Connect near neighbors once in 3D so the mesh holds together while it rotates.
  mesh.forEach((p, i) => {
    for (let j = 0; j < i; j++) {
      const b = mesh[j];
      if (p.x * b.x + p.y * b.y + p.z * b.z > 0.962) p.links.push(b);
    }
  });
  function size() {
    w = view.clientWidth;
    h = view.clientHeight;
    const ratio = Math.min(devicePixelRatio || 1, 1.6);
    view.width = w * ratio;
    view.height = h * ratio;
    g.setTransform(ratio, 0, 0, ratio, w * ratio * 0.5, 0);
    lastDraw = 0;
  }
  size();
  const observer = new ResizeObserver(size);
  observer.observe(view);

  function chime(step) {
    if (!audible || document.hidden || !window.AudioContext) return;
    audio ??= new AudioContext();
    audio.resume().catch(() => {});
    const t = audio.currentTime;
    [55, 110, 330, 440, 660].forEach((base, i) => {
      const osc = audio.createOscillator(),
        volume = audio.createGain();
      const start = t + i * 0.058,
        root = base * [1, 1.19, 1.5, 2][step];
      osc.frequency.setValueAtTime(root * (i < 2 ? 1.65 : 1), start);
      osc.frequency.exponentialRampToValueAtTime(root, start + 0.32);
      volume.gain.setValueAtTime(0, start);
      volume.gain.linearRampToValueAtTime(i < 2 ? 0.09 : 0.022, start + 0.06);
      volume.gain.exponentialRampToValueAtTime(0.0001, start + 1.65);
      osc.connect(volume).connect(audio.destination);
      osc.start(start);
      osc.stop(start + 1.7);
    });
  }
  function silence() {
    audio?.close().catch(() => {});
    audio = null;
  }
  function sound(enabled) {
    audible = enabled;
    syncAudio();
    fx.setAttribute("aria-pressed", audible);
    if (audible) chime(0);
    else silence();
  }
  fx.setAttribute("aria-pressed", audible);
  document.addEventListener("visibilitychange", silence);

  function flare(x, y, r, alpha, stretch = 1) {
    g.globalAlpha = clamp(alpha);
    g.drawImage(sprites[scene], x - r, y - r * stretch, 2 * r, 2 * r * stretch);
  }
  function core(t, r, depth, energy) {
    const a = t * 0.36 + depth * 1.1,
      c = cos(a),
      s = sin(a);
    const tone = "rgb(" + palette[scene] + ")";
    g.fillStyle = g.strokeStyle = tone;
    flare(0, 0, r * 2.2, 0.53);
    // Streamlines wrap a rippled sphere. Depth brings the closer filaments into focus.
    const bands = w < 600 ? 38 : 56;
    for (let i = 0; i < bands; i++) {
      const b = (i / bands) * TAU,
        angle = b + t * 0.22;
      const scale = r * (0.89 + 0.085 * sin(4 * b + t));
      const x0 = cos(angle),
        z0 = sin(angle);
      g.beginPath();
      for (let j = 0; j <= 70; j++) {
        const v = (j / 70) * Math.PI,
          bend = sin(v * 5 + b * 3 + t * 1.3) * 0.14;
        const radial = scale * sin(v) * (1 + bend);
        const x = radial * x0,
          y = scale * cos(v),
          z = radial * z0;
        const X = 0.77 * x + 0.61 * y + 0.15 * z,
          Y = 0.77 * y - 0.62 * x + 0.16 * z;
        if (j === 0) g.moveTo(X, Y);
        else g.lineTo(X, Y);
        const power = clamp(
          0.52 + (0.4 * z) / scale + 0.3 * sin(j * 0.26 - t * 3 + i * 0.43),
        );
        if (j % 2 === 0) {
          g.globalAlpha = power * 0.9;
          g.fillRect(X, Y, 1.2 + power * 0.6, 1.2 + power * 0.6);
        }
        if ((i * 19 + j) % 53 === 0) flare(X, Y, 5 + power * 13, power);
      }
      g.globalAlpha = 0.17 + 0.16 * z0 + 0.13 * energy;
      g.lineWidth = 0.65;
      g.stroke();
    }
    for (const p of mesh) {
      const z = p.z * c - p.x * s,
        x = p.x * c + p.z * s;
      const scale =
        (r * (1.09 + 0.05 * sin(t * 2 + p.y * 5 + p.z * 3))) / (1 - 0.15 * z);
      p.u = x * scale;
      p.v = (p.y * 0.945 + z * 0.327) * scale;
      p.light = clamp(0.56 + z * 0.4 + 0.2 * sin(7 * p.y - t * 3));
    }
    for (const p of mesh) {
      g.beginPath();
      for (const b of p.links) {
        g.moveTo(p.u, p.v);
        g.lineTo(b.u, b.v);
      }
      g.globalAlpha = 0.12 + p.light * (0.32 + 0.38 * depth);
      g.lineWidth = 0.75 + depth * 0.5;
      g.stroke();
      flare(p.u, p.v, 6 + p.light * (13 + depth * 27), p.light + 0.14);
    }
  }
  function draw(now, p) {
    const t = motion.matches ? 0 : now / 1000;
    const dive = smooth(0.08, 0.4, p) * (1 - smooth(0.64, 0.96, p));
    const shock = Math.exp(-(((p - 0.84) * 18) ** 2));
    const typing = motion.matches ? 0 : clamp(1 - (now - hit) / 580);
    const energy =
      typing * 0.55 + smooth(0, 0.25, p) * (1 - smooth(0.82, 1, p));
    const r =
      Math.min(w * 0.228, h * (small ? 0.096 : 0.173)) *
      (1 + 0.036 * sin(t * 2) + 0.07 * typing);
    const cy = small
      ? h * 0.155
      : h * (h < 400 ? 0.29 : 0.334) + dive * h * 0.067;
    g.clearRect(-w / 2, 0, w, h);
    g.save();
    g.translate(0, cy);
    g.globalCompositeOperation = "lighter";
    // A moving camera, brightening dust trails and a web of connections at each depth.
    const reach = Math.hypot(w * 0.5, h * 0.52);
    const distance = p * 2.5 - sin(p * TAU) * 0.31;
    const rgb = "rgb(" + palette[scene] + ")";
    g.strokeStyle = g.fillStyle = rgb;
    for (let i = 0; i < 860; i++) {
      const a = grains[i],
        z = (a.z + distance) % 1;
      const angle = a.a + t * 0.024 + p * 1.6,
        scale = z ** 2 * reach;
      const x = cos(angle) * scale,
        y = sin(angle) * scale;
      const alpha =
        smooth(0.16, 0.46, z) * (1 - smooth(0.87, 1, z)) * (0.23 + a.x * 0.74);
      g.globalAlpha = alpha;
      g.fillRect(x, y, 1.6 * z, 1.6 * z);
      if (i % 8 === 0) flare(x, y, (8 + 15 * a.f) * z, alpha * 0.78);
      if (dive > 0.01) {
        g.globalAlpha = alpha * dive * 0.82;
        g.lineWidth = z * 1.42;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x * (1 + dive * a.b * 0.31), y * (1 + dive * a.b * 0.31));
        g.stroke();
      }
    }
    for (let i = 0; i < 32; i++) {
      const off = i / 31 - 0.5;
      g.lineWidth = 0.65;
      g.globalAlpha = 0.15 + energy * 0.12;
      g.beginPath();
      for (let j = 0; j <= 128; j++) {
        const u = j / 64 - 1;
        const y =
          (0.48 * sin(5 * u + t * 0.73 + off * 3) +
            0.24 * cos(10 * u + off * 5 - t) +
            off * 0.28) *
          r;
        const x = u * w * 0.53;
        if (j === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
        if ((i * 7 + j) % 61 === 0)
          flare(x, y, 8 + 10 * energy, 0.68 + 0.3 * sin(t * 3 + u * 4));
      }
      g.stroke();
    }
    core(t + distance, r * (1 + 3.3 * dive), dive, energy);
    if (dive > 0.01)
      core(t + distance + 1.8, r * (0.22 + 0.37 * dive), 0, energy);
    const light = 0.27 + energy * 0.26 + 0.12 * sin(t * 2) + shock;
    flare(0, 0, r * (0.86 + energy + shock), light);
    flare(0, 0, w * 0.48, light, 0.036);
    if (job && job.mode !== "warp") {
      g.textAlign = "center";
      g.font = "600 " + (w < 510 ? 13 : 17) + "px Space,sans-serif";
      g.fillStyle = "#fff";
      g.shadowColor = "#000";
      g.shadowBlur = 8;
      job.words.forEach((word, i) => {
        const side = i % 2 === 0 ? -1 : 1;
        const delta = p - i * 0.11;
        const opacity =
          smooth(0.095, 0.23, delta) * (1 - smooth(0.47, 0.63, delta));
        const x = side * w * (0.15 + delta * 0.2);
        const y = (i < 2 ? -1 : 1) * h * 0.1 + 6 * sin(t * 2 + i);
        flare(x, y - 6, w * 0.13, opacity * 0.73, 0.3);
        g.globalAlpha = opacity;
        g.fillText(word, x, y, w * 0.31);
      });
    }
    g.restore();
  }
  function skip() {
    if (!job) return;
    const done = job.finish;
    job = null;
    progress.hidden = true;
    lastDraw = 0;
    done();
  }
  function tick(now) {
    frameId = requestAnimationFrame(tick);
    if (document.hidden || trailer.open) return;
    if (job && motion.matches) skip();
    if (!job && lastDraw && (motion.matches || now - lastDraw < 40)) return;
    lastDraw = now;
    const p = job ? clamp((now - job.start) / job.length) : 0;
    if (job) {
      if (p >= 1) {
        chime(3);
        skip();
        return;
      }
      const step = Math.floor(p * 3);
      if (step !== job.step) {
        job.step = step;
        phase.textContent = "0" + (step + 1) + "  /  " + stages[job.mode][step];
        chime(step);
      }
      progress.style.transform = "scaleX(" + p + ")";
    }
    draw(now, p);
  }
  frameId = requestAnimationFrame(tick);
  return {
    start(prompt, mode, finish) {
      const words = prompt.match(/[\p{L}\p{N}]+/gu) || [];
      const content = words.filter(
        (w) =>
          !/^(a|an|is|it|i|how|what|can|the|to|for|on|do|does|are|of|in|me|you|my|and)$/i.test(
            w,
          ),
      );
      small = false;
      progress.hidden = false;
      progress.style.transform = "scaleX(0)";
      phase.textContent = "01  /  " + stages[mode][0];
      job = {
        mode,
        finish,
        words: [...new Set(content)].slice(0, 4),
        start: performance.now(),
        length: mode === "warp" ? 2400 : 5100,
        step: 0,
      };
      chime(0);
    },
    pulse() {
      hit = performance.now();
    },
    shrink(value) {
      small = value;
      lastDraw = 0;
    },
    skip,
    sound,
    dispose() {
      cancelAnimationFrame(frameId);
      observer.disconnect();
      document.removeEventListener("visibilitychange", silence);
      silence();
      job = null;
    },
  };
}
