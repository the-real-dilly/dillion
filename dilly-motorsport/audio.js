// Dilly Motorsport - fully procedural WebAudio (no samples).
// createAudio() -> { start(), setListener(car, cam), update(cars, dt, cam), event(type, data), mute(on), setVolume(v) }
// start() must be called from a user gesture. Pass { context } to drive an OfflineAudioContext (tests).

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const SOUND_SPEED = 343;

function noiseBuffer(ctx, seconds, kind) {
  const n = Math.floor(ctx.sampleRate * seconds); const buf = ctx.createBuffer(1, n, ctx.sampleRate); const d = buf.getChannelData(0);
  if (kind === 'pink') { let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898; d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926; } }
  else for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}
function satCurve(k, n = 1024) { const c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(x * k) / Math.tanh(k); } return c; }

const ENGINES = {
  formula: { cyl: 8, idle: 3800, max: 13000, sat: 2.2, name: 'formula' },
  stock: { cyl: 8, idle: 950, max: 9000, sat: 3.4, name: 'stock' },
};

export function createAudio(opts = {}) {
  let ctx = null, started = false, muted = false, volume = 0.8;
  let master, comp, busEng, busFx, noiseW, noiseP;
  let player = null, listenerCar = null, camPos = { x: 0, y: 0, z: 0 }, camRight = { x: 1, y: 0, z: 0 }, camFwd = { x: 0, y: 0, z: 1 }, prevCamPos = null, lVel = { x: 0, y: 0, z: 0 };
  let inside = 0; const voices = new Map(); const prevState = new Map(); let playerVoice = null;
  let wind, tyre, tyreOthers, surf, crowd, limiter = { override: null, on: false, t: 0 };
  let rumble;
  const timers = { pop: 0 };
  const now = () => ctx.currentTime;

  // ------------------------------------------------------------- one-shot helpers
  function envBurst({ type = 'noise', freq = 800, q = 1, filt = 'bandpass', dur = 0.15, gain = 0.3, attack = 0.003, pan = 0, f2 = 0, bus }) {
    const t = now(); const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + dur);
    let src;
    if (type === 'noise') { src = ctx.createBufferSource(); src.buffer = noiseW; src.loop = true; src.start(t, Math.random() * 1.5); src.stop(t + dur + attack + 0.05); }
    else { src = ctx.createOscillator(); src.type = type; src.frequency.setValueAtTime(freq, t); if (f2) src.frequency.exponentialRampToValueAtTime(Math.max(10, f2), t + dur + attack); src.start(t); src.stop(t + dur + attack + 0.05); }
    const f = ctx.createBiquadFilter(); f.type = filt; f.frequency.value = freq; f.Q.value = q; src.connect(f); f.connect(g);
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); p.connect(bus || busFx); } else g.connect(bus || busFx);
  }
  function beep(freq, dur, gain = 0.2, type = 'sine', delay = 0) {
    const t = now() + delay; const o = ctx.createOscillator(); const g = ctx.createGain(); o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.008); g.gain.setValueAtTime(gain, t + Math.max(0.01, dur - 0.03)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(busFx); o.start(t); o.stop(t + dur + 0.05);
  }

  // ------------------------------------------------------------- engine voice
  function makeEngine(kind, spatial) {
    const E = ENGINES[kind]; const v = { kind, E, spatial, id: null, rpm: E.idle, last: { gain: 0 }, cut: 0, blip: 0, popT: 0 };
    const out = ctx.createGain(); out.gain.value = 0; v.out = out;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null; v.pan = pan;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = kind === 'formula' ? 0.9 : 0.7; lp.frequency.value = 2000; v.lp = lp;
    const sat = ctx.createWaveShaper(); sat.curve = satCurve(E.sat); sat.oversample = 'none';
    const amp = ctx.createGain(); amp.gain.value = 0.5; v.amp = amp;
    const mix = ctx.createGain(); mix.gain.value = 1; v.mix = mix;
    mix.connect(sat); sat.connect(lp); lp.connect(amp); amp.connect(out); if (pan) { out.connect(pan); pan.connect(busEng); } else out.connect(busEng);
    v.osc = [];
    const add = (type, mult, gain, detune = 0) => { const o = ctx.createOscillator(); o.type = type; o.detune.value = detune; const g = ctx.createGain(); g.gain.value = gain; o.connect(g); g.connect(mix); o.start(); v.osc.push({ o, mult, g, gain }); return v.osc[v.osc.length - 1]; };
    if (kind === 'formula') { add('sawtooth', 1, 0.34); add('sawtooth', 2, 0.24, 7); add('square', 0.5, 0.1); add('sawtooth', 3, 0.14, -5); add('triangle', 4, 0.07); }
    else { add('sawtooth', 1, 0.34); add('square', 0.5, 0.26); add('sawtooth', 2, 0.18, 9); add('triangle', 0.25, 0.28); add('sawtooth', 1.5, 0.09, -12); }
    // intake / exhaust noise
    const ns = ctx.createBufferSource(); ns.buffer = noiseP; ns.loop = true; const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.Q.value = 0.7; const ng = ctx.createGain(); ng.gain.value = 0.02;
    ns.connect(nf); nf.connect(ng); ng.connect(sat); ns.start(0, Math.random() * 2); v.nf = nf; v.ng = ng;
    if (kind === 'formula') { // turbo / MGU whine
      const w = ctx.createOscillator(); w.type = 'sine'; const wg = ctx.createGain(); wg.gain.value = 0; w.connect(wg); wg.connect(lp); w.start(); v.whine = w; v.whineG = wg;
      const w2 = ctx.createOscillator(); w2.type = 'triangle'; const w2g = ctx.createGain(); w2g.gain.value = 0; w2.connect(w2g); w2g.connect(out); w2.start(); v.whine2 = w2; v.whine2G = w2g;
    } else { // lumpy idle LFOs modulating the amp
      v.lfos = [0.5, 0.37].map((m) => { const o = ctx.createOscillator(); o.type = 'sine'; const g = ctx.createGain(); g.gain.value = 0; o.connect(g); g.connect(amp.gain); o.start(); return { o, g, m }; });
    }
    return v;
  }
  function killEngine(v) { try { v.osc.forEach((x) => x.o.stop()); if (v.whine) { v.whine.stop(); v.whine2.stop(); } if (v.lfos) v.lfos.forEach((l) => l.o.stop()); } catch (e) { /* ignore */ } v.out.disconnect(); if (v.pan) v.pan.disconnect(); }

  function driveEngine(v, rpm, thr, o) { // o: {gain, pitch, cutoff, pan, lump}
    const E = v.E; const t = now(); const T = 0.035; const r = clamp(rpm, 300, E.max * 1.05);
    const rr = r * (1 + v.blip) * o.pitch; const f = (rr / 60) * (E.cyl / 2); const rn = clamp(r / E.max, 0, 1.05);
    v.osc.forEach((x) => x.o.frequency.setTargetAtTime(Math.min(f * x.mult, 9000), t, T));
    const load = 0.3 + 0.7 * thr; const cutoff = (v.kind === 'formula' ? 1500 + rn * 5200 : 420 + rn * 2300) * (0.55 + 0.45 * load) * o.cutoff;
    v.lp.frequency.setTargetAtTime(Math.min(cutoff, 16000), t, T);
    v.nf.frequency.setTargetAtTime((v.kind === 'formula' ? 1800 : 350) + rn * (v.kind === 'formula' ? 3500 : 900), t, T);
    v.ng.gain.setTargetAtTime((0.015 + 0.14 * thr * rn + 0.05 * rn) * (v.kind === 'formula' ? 1 : 1.4), t, T);
    const cutMul = v.cut > 0 ? 0.12 : 1;
    const ampBase = (0.34 + 0.66 * thr) * (0.45 + 0.55 * rn) * cutMul * (v.kind === "formula" ? 1 : 0.95);
    v.amp.gain.setTargetAtTime(ampBase, t, v.cut > 0 ? 0.008 : 0.04);
    if (v.whine) { const wf = Math.min(2400 + rr * 0.55, 9500); v.whine.frequency.setTargetAtTime(wf, t, T); v.whineG.gain.setTargetAtTime(0.02 * rn * (0.4 + thr), t, T); v.whine2.frequency.setTargetAtTime(Math.min(wf * 0.5 + 300, 6000), t, T); v.whine2G.gain.setTargetAtTime(0.012 * rn * thr, t, T); }
    if (v.lfos) { const idle = clamp(1 - (r - 900) / 3200, 0, 1); const lump = (0.12 + 0.55 * idle) * o.lump; v.lfos.forEach((l) => { l.o.frequency.setTargetAtTime(Math.max(2, (rr / 60) * 2 * l.m * (l.m < 0.4 ? 1.07 : 1)), t, 0.1); l.g.gain.setTargetAtTime(lump * ampBase * 0.5, t, 0.1); }); }
    v.out.gain.setTargetAtTime(o.gain, t, 0.05);
    if (v.pan) v.pan.pan.setTargetAtTime(o.pan, t, 0.06);
  }

  function pop(kind, pan, gain) {
    if (kind === 'formula') { envBurst({ freq: 700 + Math.random() * 900, q: 0.8, dur: 0.07, gain: 0.5 * gain, pan, bus: busEng }); envBurst({ type: 'sine', freq: 260, f2: 90, dur: 0.06, gain: 0.35 * gain, pan, bus: busEng }); }
    else { envBurst({ freq: 180 + Math.random() * 140, q: 0.9, dur: 0.14, gain: 0.65 * gain, pan, bus: busEng }); envBurst({ type: 'sine', freq: 120, f2: 45, dur: 0.12, gain: 0.5 * gain, pan, bus: busEng }); }
  }

  // ------------------------------------------------------------- ambience / continuous beds
  function makeBed(buf, type, freq, q, gain) {
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = ctx.createGain(); g.gain.value = gain; s.connect(f); f.connect(g); s.start(0, Math.random()); return { s, f, g };
  }
  function build() {
    master = ctx.createGain(); master.gain.value = muted ? 0 : volume * 0.7; comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.18;
    master.connect(comp); comp.connect(ctx.destination);
    busEng = ctx.createGain(); busEng.gain.value = 0.55; busEng.connect(master); busFx = ctx.createGain(); busFx.gain.value = 0.8; busFx.connect(master);
    noiseW = noiseBuffer(ctx, 2, 'white'); noiseP = noiseBuffer(ctx, 3, 'pink');
    wind = makeBed(noiseP, 'bandpass', 500, 0.6, 0); wind.g.connect(busFx);
    const t1 = makeBed(noiseW, 'bandpass', 1900, 7, 0); const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 1100; const og = ctx.createGain(); og.gain.value = 0; o1.connect(og); o1.start(); t1.g.connect(busFx); og.connect(busFx); tyre = { n: t1, o: o1, og };
    const t2 = makeBed(noiseW, 'bandpass', 2300, 6, 0); const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 1300; const og2 = ctx.createGain(); og2.gain.value = 0; o2.connect(og2); o2.start(); const tp = ctx.createStereoPanner ? ctx.createStereoPanner() : null; t2.g.connect(tp || busFx); og2.connect(tp || busFx); if (tp) tp.connect(busFx); tyreOthers = { n: t2, o: o2, og: og2, pan: tp };
    const sg = makeBed(noiseP, 'lowpass', 500, 0.8, 0); sg.g.connect(busFx); surf = sg;
    const rn = makeBed(noiseW, 'lowpass', 380, 1.2, 0); const lfo = ctx.createOscillator(); lfo.type = 'sawtooth'; lfo.frequency.value = 30; const lg = ctx.createGain(); lg.gain.value = 0; lfo.connect(lg); lg.connect(rn.g.gain); lfo.start(); rn.g.connect(busFx); rumble = { n: rn, lfo, lg };
    // crowd
    const c1 = makeBed(noiseP, 'bandpass', 650, 0.5, 0.0); const c2 = makeBed(noiseW, 'bandpass', 2100, 0.6, 0.0); const cg = ctx.createGain(); cg.gain.value = 0.05; c1.g.connect(cg); c2.g.connect(cg); cg.connect(busFx);
    const cl = ctx.createOscillator(); cl.frequency.value = 0.13; const cld = ctx.createGain(); cld.gain.value = 0.35; cl.connect(cld); cld.connect(c1.g.gain); cl.start(); const cl2 = ctx.createOscillator(); cl2.frequency.value = 0.31; const cld2 = ctx.createGain(); cld2.gain.value = 0.2; cl2.connect(cld2); cld2.connect(c2.g.gain); cl2.start();
    c1.g.gain.value = 0.7; c2.g.gain.value = 0.18; crowd = { out: cg, base: 0.05, cheer: 0, f1: c1.f, f2: c2.f };
  }

  // ------------------------------------------------------------- listener
  function readCam(cam) {
    if (!cam) return;
    const p = cam.position || (cam.matrixWorld ? { x: cam.matrixWorld.elements[12], y: cam.matrixWorld.elements[13], z: cam.matrixWorld.elements[14] } : null);
    if (p) { camPos = { x: p.x, y: p.y, z: p.z }; }
    if (cam.matrixWorld) { const e = cam.matrixWorld.elements; camRight = { x: e[0], y: e[1], z: e[2] }; camFwd = { x: -e[8], y: -e[9], z: -e[10] }; }
    else if (cam.quaternion) { const q = cam.quaternion; const x = q.x, y = q.y, z = q.z, w = q.w; camRight = { x: 1 - 2 * (y * y + z * z), y: 2 * (x * y + w * z), z: 2 * (x * z - w * y) }; camFwd = { x: -2 * (x * z + w * y), y: -2 * (y * z - w * x), z: -(1 - 2 * (x * x + y * y)) }; }
    else if (cam.yaw !== undefined) { camRight = { x: Math.cos(cam.yaw), y: 0, z: -Math.sin(cam.yaw) }; camFwd = { x: Math.sin(cam.yaw), y: 0, z: Math.cos(cam.yaw) }; }
  }
  function carVel(c) { const s = c.speed || 0; return { x: Math.sin(c.yaw || 0) * s, y: 0, z: Math.cos(c.yaw || 0) * s }; }

  // ------------------------------------------------------------- per-frame update
  function update(cars, dt, cam) {
    if (!started || !ctx) return; dt = clamp(dt || 0.016, 0.001, 0.2);
    readCam(cam);
    if (prevCamPos) lVel = { x: (camPos.x - prevCamPos.x) / dt, y: 0, z: (camPos.z - prevCamPos.z) / dt }; prevCamPos = { ...camPos };
    const pc = listenerCar || (cars && cars.find((c) => c.isPlayer)) || null; player = pc;
    if (pc && listenerCar) lVel = carVel(pc);
    const t = now();
    // inside (cockpit) detection: camera within ~2.2 m of the player car
    if (pc) { const d = Math.hypot(camPos.x - pc.x, camPos.y - (pc.y + 0.8), camPos.z - pc.z); inside += ((d < 2.4 ? 1 : 0) - inside) * Math.min(1, dt * 8); }
    // player engine
    if (pc && !pc.retired) {
      const kind = pc.series === 'stock' ? 'stock' : 'formula';
      if (!playerVoice || playerVoice.kind !== kind) { if (playerVoice) killEngine(playerVoice); playerVoice = makeEngine(kind, false); }
      const pv = playerVoice; const thr = pc.throttle || 0; const prev = prevState.get(pc.id) || { gear: pc.gear, thr, rpm: pc.rpm };
      stepVoiceFx(pv, pc, prev, thr, dt, 0, 1);
      driveEngine(pv, pc.rpm || ENGINES[kind].idle, thr, { gain: (0.95 + 0.25 * inside) * 0.85, pitch: 1, cutoff: 1 - 0.38 * inside + 0.0, pan: 0, lump: 1 });
      prevState.set(pc.id, { gear: pc.gear, thr, rpm: pc.rpm });
    } else if (playerVoice) { playerVoice.out.gain.setTargetAtTime(0, t, 0.1); }
    // others
    const list = [];
    if (cars) for (const c of cars) { if (!c || (pc && c.id === pc.id) || c.retired) continue; const dx = c.x - camPos.x, dy = (c.y || 0) - camPos.y, dz = c.z - camPos.z; list.push({ c, d: Math.hypot(dx, dy, dz), dx, dy, dz }); }
    list.sort((a, b) => a.d - b.d); const near = list.slice(0, 8); const keep = new Set(near.map((n) => n.c.id));
    for (const [id, v] of voices) if (!keep.has(id)) { v.out.gain.setTargetAtTime(0, t, 0.08); v.idleT = (v.idleT || 0) + dt; if (v.idleT > 0.6) { killEngine(v); voices.delete(id); } }
    let sqW = 0, sqPan = 0, sqSl = 0;
    for (const n of near) {
      const c = n.c; const kind = c.series === 'stock' ? 'stock' : 'formula'; let v = voices.get(c.id);
      if (v && v.kind !== kind) { killEngine(v); voices.delete(c.id); v = null; }
      if (!v) { v = makeEngine(kind, true); v.id = c.id; voices.set(c.id, v); }
      v.idleT = 0; const d = Math.max(n.d, 0.5);
      const ux = n.dx / d, uy = n.dy / d, uz = n.dz / d; const sv = carVel(c);
      const vs = sv.x * ux + sv.z * uz; const vl = lVel.x * ux + lVel.z * uz; // along line listener->source
      const dop = clamp((SOUND_SPEED - vl) / (SOUND_SPEED - vs), 0.7, 1.4);
      const ref = 7; const g = ref / (ref + 1.3 * Math.max(0, d - ref)); const pan = clamp(ux * camRight.x + uz * camRight.z, -1, 1);
      const prev = prevState.get(c.id) || { gear: c.gear, thr: c.throttle || 0, rpm: c.rpm };
      const thr = c.throttle || 0; stepVoiceFx(v, c, prev, thr, dt, pan, g);
      driveEngine(v, c.rpm || v.E.idle, thr, { gain: clamp(g, 0, 1) * 0.8, pitch: dop, cutoff: clamp(1 / (1 + d / 90), 0.18, 1), pan: pan * 0.9, lump: 1 });
      prevState.set(c.id, { gear: c.gear, thr, rpm: c.rpm });
      const slip = Math.max(...(c.slip || [0]), 0); if (slip > 0.4 && d < 70) { const w = g * (slip - 0.35); sqW += w; sqPan += pan * w; sqSl = Math.max(sqSl, slip); }
      if (d < 22 && g > 0.3) crowd.cheer = Math.max(crowd.cheer, 0.12 * g * Math.min(1, (c.speed || 0) / 60));
    }
    // player tyre / wind / surface
    if (pc) {
      const spd = pc.speed || 0; const slip = Math.max(0, ...(pc.slip || [0]));
      const sq = pc.retired ? 0 : clamp((slip - 0.32) / 0.55, 0, 1) * clamp(spd / 14, 0, 1);
      tyre.n.g.gain.setTargetAtTime(sq * 0.16, t, 0.04); tyre.og.gain.setTargetAtTime(sq * sq * 0.04, t, 0.04); tyre.o.frequency.setTargetAtTime(1000 + slip * 450 + spd * 2.2, t, 0.06); tyre.n.f.frequency.setTargetAtTime(1500 + slip * 900 + spd * 6, t, 0.06);
      wind.g.gain.setTargetAtTime(Math.pow(clamp(spd / 95, 0, 1.2), 1.7) * 0.34 * (1 - 0.5 * inside), t, 0.1); wind.f.frequency.setTargetAtTime(260 + spd * 7, t, 0.1);
      const sf = pc.surface || []; let kerb = 0, loose = 0, gravel = 0; for (const s of sf) { if (s === 'kerb') kerb++; else if (s === 'grass' || s === 'apron') loose++; else if (s === 'gravel') gravel++; }
      const sp = clamp(spd / 40, 0, 1);
      rumble.n.g.gain.setTargetAtTime(kerb ? 0.0 : 0.0, t, 0.02); rumble.lg.gain.setTargetAtTime(kerb ? 0.28 * sp * Math.min(1, kerb / 2 + 0.4) : 0, t, 0.02); rumble.lfo.frequency.setTargetAtTime(clamp(spd * 1.1, 8, 90), t, 0.05);
      surf.g.gain.setTargetAtTime((loose * 0.07 + gravel * 0.12) * sp, t, 0.05); surf.f.frequency.setTargetAtTime(gravel ? 1400 : 420, t, 0.1);
      // pit limiter beeps
      const lim = limiter.override !== null ? limiter.override : !!pc.inPit; if (lim) { limiter.t -= dt; if (limiter.t <= 0) { limiter.t = 0.55; beep(2350, 0.09, 0.07, 'square'); } } else limiter.t = 0;
      // pops: lift-off
    }
    if (tyreOthers) { const k = sqW > 0 ? clamp(sqW * 1.3, 0, 1) : 0; tyreOthers.n.g.gain.setTargetAtTime(k * 0.12, t, 0.06); tyreOthers.og.gain.setTargetAtTime(k * k * 0.03, t, 0.06); if (tyreOthers.pan) tyreOthers.pan.pan.setTargetAtTime(sqW > 0 ? clamp(sqPan / sqW, -1, 1) : 0, t, 0.1); tyreOthers.o.frequency.setTargetAtTime(1250 + sqSl * 400, t, 0.1); }
    // crowd
    crowd.cheer *= Math.exp(-dt * 0.8); crowd.out.gain.setTargetAtTime(crowd.base + crowd.cheer * 0.35, t, 0.2);
    crowd.f1.frequency.setTargetAtTime(600 + crowd.cheer * 700, t, 0.3);
    for (const [, v] of voices) { v.cut = Math.max(0, v.cut - dt); v.blip *= Math.exp(-dt * 7); }
    if (playerVoice) { playerVoice.cut = Math.max(0, playerVoice.cut - dt); playerVoice.blip *= Math.exp(-dt * 7); }
  }
  function stepVoiceFx(v, c, prev, thr, dt, pan, g) {
    if (c.gear !== prev.gear && c.gear > 0 && prev.gear > 0) { if (c.gear > prev.gear) { v.cut = 0.09; } else { v.blip = 0.1; v.cut = 0.04; } if (g > 0.25) envBurst({ freq: 140, q: 0.7, filt: 'lowpass', dur: 0.05, gain: 0.12 * g, pan, bus: busEng }); }
    const maxR = v.E.max; const rn = (c.rpm || 0) / maxR;
    if (prev.thr > 0.55 && thr < 0.12 && rn > 0.4 && g > 0.12) { v.popT = 0.5 + Math.random() * 0.3; pop(v.kind, pan, g * (0.5 + rn * 0.7)); }
    if (v.popT > 0) { v.popT -= dt; if (thr < 0.1 && Math.random() < dt * (v.kind === 'stock' ? 14 : 9) && rn > 0.35 && g > 0.12) pop(v.kind, pan, g * (0.3 + 0.5 * rn)); }
  }

  // ------------------------------------------------------------- events
  function event(type, data) {
    if (!started || !ctx) return; data = data || {}; const k = typeof data === 'number' ? { n: data } : data;
    switch (type) {
      case 'gearUp': if (playerVoice) { playerVoice.cut = 0.1; } envBurst({ freq: 160, q: 0.6, filt: 'lowpass', dur: 0.06, gain: 0.16 }); break;
      case 'gearDown': if (playerVoice) { playerVoice.blip = 0.1; playerVoice.cut = 0.05; } envBurst({ freq: 140, q: 0.6, filt: 'lowpass', dur: 0.07, gain: 0.14 }); break;
      case 'collision': { const i = clamp(k.intensity != null ? k.intensity : (k.force != null ? k.force / 30 : 0.6), 0.1, 1); const pan = clamp(k.pan || 0, -1, 1);
        envBurst({ type: 'sine', freq: 170, f2: 38, dur: 0.28 + 0.2 * i, gain: 0.8 * i + 0.1, pan }); envBurst({ freq: 900, q: 0.5, filt: 'bandpass', dur: 0.25, gain: 0.55 * i, pan }); envBurst({ freq: 3200, q: 0.8, filt: 'highpass', dur: 0.12, gain: 0.3 * i, pan });
        for (let j = 0; j < 3; j++) { envBurst({ type: 'square', freq: 400 + Math.random() * 900, f2: 200, dur: 0.05, gain: 0.08 * i, pan }); }
        crowd.cheer = Math.max(crowd.cheer, 0.25 * i); break; }
      case 'kerb': envBurst({ type: 'sine', freq: 95, f2: 55, dur: 0.1, gain: 0.35 * clamp(k.intensity != null ? k.intensity : 0.6, 0.1, 1) }); envBurst({ freq: 220, q: 1, filt: 'lowpass', dur: 0.08, gain: 0.25 }); break;
      case 'pitLimiter': if (k.on === undefined) beep(2350, 0.12, 0.09, 'square'); else { limiter.override = !!k.on; if (k.on) { beep(2350, 0.12, 0.09, 'square'); limiter.t = 0.55; } } break;
      case 'flagGreen': beep(660, 0.12, 0.13, 'triangle'); beep(990, 0.22, 0.13, 'triangle', 0.13); crowd.cheer = Math.max(crowd.cheer, 0.5); break;
      case 'flagYellow': beep(520, 0.16, 0.14, 'square'); beep(520, 0.16, 0.14, 'square', 0.24); beep(390, 0.3, 0.12, 'square', 0.48); break;
      case 'flagChequered': [784, 988, 1175, 1568].forEach((f, i) => beep(f, 0.22, 0.12, 'triangle', i * 0.11)); crowd.cheer = 1.4; break;
      case 'countdown': { const n = k.n !== undefined ? k.n : k.value; const go = k.go || n === 0 || n === 'go' || n === 'green'; if (go) { beep(1568, 0.6, 0.16, 'sine'); beep(784, 0.6, 0.08, 'triangle'); crowd.cheer = Math.max(crowd.cheer, 0.6); } else beep(880, 0.14, 0.15, 'sine'); break; }
      default: break;
    }
  }

  // ------------------------------------------------------------- public
  return {
    async start() {
      if (started) return;
      ctx = opts.context || new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
      build(); started = true; if (ctx.state === 'suspended' && ctx.resume) { try { await ctx.resume(); } catch (e) { /* needs gesture */ } }
    },
    setListener(car, cam) { listenerCar = car || null; if (cam) readCam(cam); },
    update, event,
    mute(on) { muted = !!on; if (master) master.gain.setTargetAtTime(muted ? 0 : volume * 0.7, now(), 0.03); },
    setVolume(v) { volume = clamp(v, 0, 1.5); if (master && !muted) master.gain.setTargetAtTime(volume * 0.7, now(), 0.03); },
    get context() { return ctx; }, get started() { return started; },
    stop() { if (ctx && ctx.close && !opts.context) ctx.close(); started = false; },
  };
}
