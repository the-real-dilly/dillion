// THIN AIR - audio.js : fully procedural WebAudio. No samples, no external files.
//
// API (contract): createAudio({context?}) -> { start(), update(dt, listener, world), event(name, data), mute(b), setVolume(v) }
//   listener : { x,y,z, yaw } | { pos:{x,y,z}, yaw } | { position, forward }   (yaw 0 faces -Z)
//   world    : { alt, hypoxia 0..1, stamina 0..1, speed (m/s), exertion 0..1, o2Flow 0..1, wind (0..1 or m/s), storm 0..1, breath 0..1 (phase), mode }
//   event(name, data) names: step{surface,speed}  axe{surface}  slip  fall  arrest  ropeTaut{amount}  gust{amount}  avalanche{dist}
//        icefall{pos}  o2{on}  camp  summit  ping  hallucination{id,pos,on,sound}  ui{kind}   (ui kinds: click confirm back warn toggle open)
//        data.at = seconds from now (extra, handy for offline renders).
// Layers: wind (rises with altitude + gusts), mask breathing (faster and ragged with hypoxia), heartbeat (louder + faster with hypoxia),
//   sparse ambient music (pad chords + a few notes), hypoxia low-pass that muffles everything except the heartbeat.
//   Hallucination sounds are 3D (PannerNode) and only play for the viewer: phone ring, piano, DJ beat, granny hum, distant voices calling,
//   radio, arcade, ice-cream jingle, lighthouse bell, wind chimes.
// Extras: audio.context, audio.master (GainNode), audio.analyser (AnalyserNode on the output), audio.stopAll(), audio.isOffline,
//   audio.stats() -> { voices }.   With an OfflineAudioContext the module keeps a VIRTUAL CLOCK that update(dt) advances, so a script can
//   build a whole timeline (update loop + event(..., {at})) before startRendering().
// Autoplay: construct without a context and call start() from a user gesture; start() resumes the context.
import * as THREE from 'three';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const rnd = (a = 0, b = 1) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function createAudio(opts = {}) {
  let ctx = opts.context || null;
  const Off = typeof OfflineAudioContext !== 'undefined' ? OfflineAudioContext : null;
  let virtual = !!(ctx && Off && ctx instanceof Off), vt = 0;
  let built = false, started = false, muted = false, volume = opts.volume != null ? opts.volume : 0.85;
  const N = {}; // nodes
  const bufs = {};
  const hall = new Map(); // active hallucination loops
  let voices = 0;
  const S = { alt: 5100, hyp: 0, stamina: 1, exertion: 0, o2Flow: 1, wind: 0.3, storm: 0, speed: 0, breathPhase: null, gustEv: 0 };
  const sched = { breathNext: 0, heartNext: 0, musicNext: 0, noteNext: 0, chordIdx: 0, lastBreathPhase: 0 };
  const T = () => (virtual ? vt : ctx.currentTime);

  // ------------------------------------------------------------------ buffers
  function makeBuffers() {
    const sr = ctx.sampleRate, len = Math.floor(sr * 3);
    const mk = () => ctx.createBuffer(1, len, sr);
    const w = mk(), p = mk(), b = mk(); const wd = w.getChannelData(0), pd = p.getChannelData(0), bd = b.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const x = Math.random() * 2 - 1; wd[i] = x;
      b0 = 0.99886 * b0 + x * 0.0555179; b1 = 0.99332 * b1 + x * 0.0750759; b2 = 0.969 * b2 + x * 0.153852; b3 = 0.8665 * b3 + x * 0.3104856; b4 = 0.55 * b4 + x * 0.5329522; b5 = -0.7616 * b5 - x * 0.016898;
      pd[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + x * 0.5362) * 0.11; b6 = x * 0.115926;
      last = (last + 0.02 * x) / 1.02; bd[i] = last * 3.5;
    }
    bufs.white = w; bufs.pink = p; bufs.brown = b;
    // reverb impulse: decaying stereo noise
    const rl = Math.floor(sr * 2.6), ir = ctx.createBuffer(2, rl, sr);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < rl; i++) { const t = i / rl; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 2.6) * (1 - Math.exp(-i / (sr * 0.012))); } }
    bufs.ir = ir;
  }

  // ------------------------------------------------------------------ graph
  function build() {
    if (built) return; built = true;
    if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; ctx = new AC({ latencyHint: 'interactive' }); virtual = false; }
    makeBuffers();
    const g = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; return n; };
    N.master = g(muted ? 0 : volume);
    N.comp = ctx.createDynamicsCompressor(); N.comp.threshold.value = -16; N.comp.knee.value = 14; N.comp.ratio.value = 5; N.comp.attack.value = 0.004; N.comp.release.value = 0.22;
    N.analyser = ctx.createAnalyser(); N.analyser.fftSize = 1024;
    N.muffle = ctx.createBiquadFilter(); N.muffle.type = 'lowpass'; N.muffle.frequency.value = 20000; N.muffle.Q.value = 0.5;
    N.muffle2 = ctx.createBiquadFilter(); N.muffle2.type = 'lowpass'; N.muffle2.frequency.value = 22000; N.muffle2.Q.value = 0.3;
    N.pre = g(1); N.sfx = g(1); N.wind = g(1); N.music = g(0.5); N.spatial = g(1); N.mask = g(1); N.direct = g(1);
    N.rev = ctx.createConvolver(); N.rev.buffer = bufs.ir; N.revIn = g(0.5); N.revOut = g(0.7);
    N.revIn.connect(N.rev); N.rev.connect(N.revOut); N.revOut.connect(N.pre);
    for (const n of [N.sfx, N.wind, N.music, N.spatial, N.mask]) n.connect(N.pre);
    N.pre.connect(N.muffle); N.muffle.connect(N.muffle2); N.muffle2.connect(N.comp);
    N.direct.connect(N.comp);                       // heartbeat bypasses the muffle
    N.comp.connect(N.master); N.master.connect(N.analyser); N.master.connect(ctx.destination);
    buildWind();
  }

  function nsrc(kind, t, dur, off) {
    const s = ctx.createBufferSource(); s.buffer = bufs[kind]; s.loop = true;
    s.start(t, off != null ? off : Math.random() * 2.5); s.stop(t + dur); return s;
  }
  function clean(src, ...nodes) { voices++; src.onended = () => { voices--; try { src.disconnect(); nodes.forEach((n) => n.disconnect()); } catch (e) { /* ignore */ } }; }

  // filtered noise burst with envelope. o: kind, ftype, f, f2, q, gain, a, hp, pan
  function burst(dest, t, dur, o) {
    const s = nsrc(o.kind || 'white', t, dur + 0.1); const f = ctx.createBiquadFilter(); f.type = o.ftype || 'bandpass'; f.frequency.setValueAtTime(o.f || 1000, t);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + dur); f.Q.value = o.q != null ? o.q : 1;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.gain != null ? o.gain : 0.3, t + (o.a || 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let last = g; s.connect(f); f.connect(g);
    let extra = null; if (o.hp) { extra = ctx.createBiquadFilter(); extra.type = 'highpass'; extra.frequency.value = o.hp; g.connect(extra); last = extra; }
    last.connect(dest); clean(s, f, g, extra || g); return { f, g, s };
  }
  // oscillator tone with envelope. o: type, f, f2, gain, a, vib {rate,depth}, lp, detune, fm
  function tone(dest, t, dur, o) {
    const osc = ctx.createOscillator(); osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(o.f, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + (o.glide || dur)); if (o.detune) osc.detune.value = o.detune;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.gain != null ? o.gain : 0.2, t + (o.a || 0.01));
    if (o.hold) g.gain.setValueAtTime(o.gain != null ? o.gain : 0.2, t + (o.a || 0.01) + o.hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const extra = [];
    let tail = osc; if (o.lp) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = o.lp; osc.connect(lp); tail = lp; extra.push(lp); }
    tail.connect(g); g.connect(dest);
    if (o.vib) { const l = ctx.createOscillator(); l.frequency.value = o.vib.rate; const lg = ctx.createGain(); lg.gain.value = o.vib.depth; l.connect(lg); lg.connect(osc.frequency); l.start(t); l.stop(t + dur + 0.05); extra.push(l, lg); }
    osc.start(t); osc.stop(t + dur + 0.05); clean(osc, g, ...extra); return { osc, g };
  }
  const bell = (dest, t, f, dur = 1.6, gain = 0.15, wet = 0.5) => { // soft chime: a few partials + reverb send
    const bus = ctx.createGain(); bus.gain.value = 1; bus.connect(dest); if (wet) { const s = ctx.createGain(); s.gain.value = wet; bus.connect(s); s.connect(N.revIn); }
    [[1, 1], [2.01, 0.35], [2.76, 0.18], [4.07, 0.08]].forEach(([m, a]) => tone(bus, t, dur / m ** 0.3, { f: f * m, gain: gain * a, a: 0.004 }));
    setTimeout(() => { try { bus.disconnect(); } catch (e) { /* ignore */ } }, 0 + (virtual ? 0 : (dur + 2) * 1000));
  };

  // ------------------------------------------------------------------ continuous layers: wind
  function buildWind() {
    const mkLayer = (kind, ftype, f, q, gain) => {
      const s = ctx.createBufferSource(); s.buffer = bufs[kind]; s.loop = true; s.start(0, Math.random() * 2);
      const fl = ctx.createBiquadFilter(); fl.type = ftype; fl.frequency.value = f; fl.Q.value = q; const g = ctx.createGain(); g.gain.value = gain;
      s.connect(fl); fl.connect(g); g.connect(N.wind); return { s, fl, g };
    };
    N.wLow = mkLayer('brown', 'lowpass', 260, 0.6, 0.0);
    N.wMid = mkLayer('pink', 'bandpass', 520, 0.9, 0.0);
    N.wHi = mkLayer('white', 'bandpass', 2400, 0.7, 0.0);
    // slow LFOs for gusting
    const lfo = (rate, depth, param) => { const o = ctx.createOscillator(); o.frequency.value = rate; const lg = ctx.createGain(); lg.gain.value = depth; o.connect(lg); lg.connect(param); o.start(0); return { o, lg }; };
    N.gustL = [lfo(0.11, 120, N.wMid.fl.frequency), lfo(0.29, 0.02, N.wMid.g.gain), lfo(0.07, 0.03, N.wLow.g.gain), lfo(0.17, 400, N.wHi.fl.frequency)];
    N.gustBus = ctx.createGain(); N.gustBus.gain.value = 1;
  }
  function windTargets(dt) {
    const altN = clamp((S.alt - 5100) / 3440, 0, 1);
    const w = S.wind > 1.5 ? clamp(S.wind / 28, 0, 1) : clamp(S.wind, 0, 1);
    const base = 0.035 + 0.07 * altN + w * 0.2 + S.storm * 0.22;
    const gust = S.gustEv; // 0..1 event gust
    const tc = 0.35, t = T();
    N.wLow.g.gain.setTargetAtTime(base * 1.2 + gust * 0.12, t, tc);
    N.wMid.g.gain.setTargetAtTime(base * 0.9 + gust * 0.16, t, tc);
    N.wHi.g.gain.setTargetAtTime(base * 0.25 * (0.4 + altN) + S.storm * 0.12 + gust * 0.09, t, tc);
    N.wMid.fl.frequency.setTargetAtTime(380 + w * 700 + altN * 300 + gust * 500, t, 0.6);
    N.wHi.fl.frequency.setTargetAtTime(1800 + altN * 1600 + gust * 1500, t, 0.8);
    S.gustEv *= Math.exp(-dt * 0.55);
  }

  // ------------------------------------------------------------------ breathing (mask) + heartbeat
  function breath(t, ragged, flow, hyp) {
    const period = 1 / (0.26 + hyp * 0.62 + S.exertion * 0.5);
    const inh = clamp(period * 0.42, 0.28, 1.2), exh = clamp(period * 0.5, 0.3, 1.4);
    const amp = (0.05 + hyp * 0.08 + S.exertion * 0.05) * (0.85 + Math.random() * 0.3 * (0.4 + ragged));
    const maskOn = flow > 0.05;
    // inhale: regulator valve rush through the mask (bandpass noise rising)
    const f0 = maskOn ? 1100 : 700, f1 = maskOn ? 2200 + hyp * 800 : 1500 + hyp * 900;
    burst(N.mask, t, inh, { kind: 'pink', ftype: 'bandpass', f: f0, f2: f1, q: maskOn ? 1.6 : 0.9, gain: amp * 2.2, a: inh * 0.4 });
    if (maskOn) burst(N.mask, t, inh * 0.8, { kind: 'white', ftype: 'highpass', f: 3500, q: 0.5, gain: amp * 0.25 * flow, a: inh * 0.5 });
    // exhale: softer puff through the mask exhale valve
    const te = t + inh + 0.08;
    burst(N.mask, te, exh, { kind: 'pink', ftype: 'bandpass', f: maskOn ? 900 : 600, f2: 450, q: 0.8, gain: amp * 1.6, a: 0.05 });
    if (maskOn) tone(N.mask, te, 0.09, { type: 'sine', f: 180, gain: amp * 0.5, a: 0.005 });   // valve flutter
    // ragged: rasp, wheeze whistle, occasional double-gasp
    if (ragged > 0.25) {
      burst(N.mask, t + 0.02, inh, { kind: 'white', ftype: 'bandpass', f: 3000, q: 4, gain: amp * ragged * 0.7, a: inh * 0.3 });
      if (Math.random() < ragged * 0.8) tone(N.mask, t + inh * 0.2, inh * 0.8, { type: 'sine', f: 2200 + rnd(-200, 300), f2: 2600, gain: amp * ragged * 0.14, a: 0.1, vib: { rate: 7, depth: 30 } });
    }
    if (ragged > 0.55 && Math.random() < ragged * 0.55) burst(N.mask, te + exh * 0.55, 0.22, { kind: 'pink', ftype: 'bandpass', f: 1300, f2: 2400, q: 1.5, gain: amp * 1.5, a: 0.03 }); // gasp
    return period;
  }
  function heartbeat(t, hyp) {
    const lvl = clamp((hyp - 0.12) / 0.5, 0, 1); if (lvl <= 0.01) return;
    const gain = 0.16 + 0.3 * lvl;
    const thump = (tt, g) => {
      tone(N.direct, tt, 0.2, { type: 'sine', f: 78, f2: 38, gain: g, a: 0.006 });
      burst(N.direct, tt, 0.09, { kind: 'brown', ftype: 'lowpass', f: 160, q: 0.5, gain: g * 0.9, a: 0.004 });
    };
    const period = 60 / (62 + hyp * 98);
    thump(t, gain); thump(t + period * 0.3, gain * 0.62);
    return period;
  }

  // ------------------------------------------------------------------ ambient music (pads + sparse notes)
  const CHORDS = [[50, 57, 62, 65, 69], [46, 53, 58, 62, 65], [53, 60, 64, 67, 72], [55, 62, 65, 70, 74], [48, 55, 60, 64, 67]];
  const SCALE = [62, 64, 65, 69, 72, 74, 76, 77, 81]; // D dorian-ish pentatonic spread
  function pad(t, chord) {
    const len = 18, bus = ctx.createGain(); bus.gain.setValueAtTime(0.0001, t); bus.gain.linearRampToValueAtTime(1, t + 5); bus.gain.setValueAtTime(1, t + len - 6); bus.gain.linearRampToValueAtTime(0.0001, t + len);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 800 + S.hyp * -300 + clamp((S.alt - 5100) / 3440, 0, 1) * 300; bus.connect(lp); lp.connect(N.music);
    const send = ctx.createGain(); send.gain.value = 0.6; lp.connect(send); send.connect(N.revIn);
    chord.forEach((m, i) => {
      for (const d of [-7, 6]) {
        const o = ctx.createOscillator(); o.type = i % 2 ? 'triangle' : 'sine'; o.frequency.value = mtof(m); o.detune.value = d + S.hyp * rnd(-25, 25);
        const g = ctx.createGain(); g.gain.value = 0.07 / (1 + i * 0.15); o.connect(g); g.connect(bus); o.start(t); o.stop(t + len + 0.1);
        o.onended = () => { try { o.disconnect(); g.disconnect(); } catch (e) { /* ignore */ } };
      }
    });
    setTimeout(() => { try { bus.disconnect(); lp.disconnect(); send.disconnect(); } catch (e) { /* ignore */ } }, virtual ? 0 : (len + 1) * 1000);
  }
  function note(t) {
    const m = pick(SCALE) + (Math.random() < 0.2 ? 12 : 0);
    const bus = ctx.createGain(); bus.connect(N.music);
    tone(bus, t, 3.2, { type: 'sine', f: mtof(m), gain: 0.1, a: 0.01 }); tone(bus, t, 1.4, { type: 'triangle', f: mtof(m) * 2, gain: 0.025, a: 0.01 });
    const s = ctx.createGain(); s.gain.value = 0.9; bus.connect(s); s.connect(N.revIn);
    setTimeout(() => { try { bus.disconnect(); s.disconnect(); } catch (e) { /* ignore */ } }, virtual ? 0 : 5000);
  }

  // ------------------------------------------------------------------ one-shot events
  const EV = {};
  EV.step = (d, t) => {
    const surf = d.surface || 'snow', sp = 2.4 * clamp((d.speed != null ? d.speed : 1.2) / 2.2, 0.3, 1.3), v = rnd(0.85, 1.15);
    const o = N.sfx;
    if (surf === 'ice') { // glassy scrape + tiny tick
      burst(o, t, 0.07, { ftype: 'highpass', f: 4200 * v, q: 0.7, gain: 0.10 * sp, a: 0.002 }); tone(o, t, 0.05, { type: 'triangle', f: 3300 * v, f2: 2400, gain: 0.035 * sp, a: 0.001 });
    } else if (surf === 'rock') {
      burst(o, t, 0.05, { ftype: 'bandpass', f: 1400 * v, q: 2.5, gain: 0.16 * sp, a: 0.001 }); burst(o, t + 0.012, 0.04, { ftype: 'bandpass', f: 2600 * v, q: 3, gain: 0.07 * sp, a: 0.001 });
    } else { // snow crunch: a cluster of tiny crackles
      for (let i = 0; i < 4; i++) burst(o, t + i * rnd(0.012, 0.03), rnd(0.03, 0.07), { kind: 'white', ftype: 'bandpass', f: rnd(1700, 3400) * v, q: 1.2, gain: rnd(0.04, 0.09) * sp, a: 0.002 });
      burst(o, t, 0.12, { kind: 'brown', ftype: 'lowpass', f: 380, q: 0.5, gain: 0.07 * sp, a: 0.006 });
    }
  };
  EV.axe = (d, t) => {
    const ice = (d.surface || 'ice') === 'ice', o = N.sfx;
    tone(o, t, 0.13, { type: 'sine', f: 190, f2: 55, gain: 0.34, a: 0.002 });
    burst(o, t, 0.06, { ftype: 'bandpass', f: ice ? 2600 : 1500, q: 1.4, gain: 0.26, a: 0.001 });
    if (ice) { tone(o, t + 0.01, 0.35, { type: 'sine', f: 1850, gain: 0.05, a: 0.002 }); tone(o, t + 0.01, 0.2, { type: 'sine', f: 2750, gain: 0.025, a: 0.002 }); }
    else burst(o, t + 0.01, 0.1, { kind: 'brown', ftype: 'lowpass', f: 500, gain: 0.15 });
  };
  EV.slip = (d, t) => {
    const o = N.sfx;
    burst(o, t, 0.55, { kind: 'white', ftype: 'bandpass', f: 4200, f2: 900, q: 0.9, gain: 0.24, a: 0.02 });
    burst(o, t + 0.02, 0.35, { kind: 'pink', ftype: 'lowpass', f: 900, q: 0.5, gain: 0.18, a: 0.03 });
    burst(o, t + 0.05, 0.25, { kind: 'pink', ftype: 'bandpass', f: 1200, f2: 2600, q: 1.5, gain: 0.10, a: 0.05 }); // startled gasp
  };
  EV.fall = (d, t) => {
    const o = N.sfx, len = 1.8;
    const b = burst(o, t, len, { kind: 'pink', ftype: 'bandpass', f: 300, f2: 1600, q: 0.8, gain: 0.4, a: 0.08 });
    const lf = ctx.createOscillator(); lf.frequency.value = 9; const lg = ctx.createGain(); lg.gain.value = 0.18; lf.connect(lg); lg.connect(b.g.gain); lf.start(t); lf.stop(t + len + 0.1);
    for (let i = 0; i < 5; i++) { tone(o, t + 0.2 + i * 0.28, 0.14, { type: 'sine', f: 120 - i * 6, f2: 45, gain: 0.2, a: 0.003 }); burst(o, t + 0.2 + i * 0.28, 0.06, { ftype: 'bandpass', f: 900, q: 1, gain: 0.12, a: 0.001 }); }
    burst(o, t + len * 0.8, 0.3, { kind: 'white', ftype: 'highpass', f: 3000, q: 0.5, gain: 0.12, a: 0.01 });
  };
  EV.arrest = (d, t) => {
    const o = N.sfx, len = d.len || 1.3;
    const b = burst(o, t, len, { kind: 'white', ftype: 'bandpass', f: 1500, f2: 700, q: 1.2, gain: 0.36, a: 0.03 });
    const lf = ctx.createOscillator(); lf.type = 'square'; lf.frequency.value = 26; const lg = ctx.createGain(); lg.gain.value = 0.12; lf.connect(lg); lg.connect(b.g.gain); lf.start(t); lf.stop(t + len + 0.1);
    burst(o, t, 0.25, { kind: 'brown', ftype: 'lowpass', f: 300, gain: 0.28, a: 0.01 });
    tone(o, t + len, 0.18, { type: 'sine', f: 100, f2: 40, gain: 0.25, a: 0.003 });
  };
  EV.ropeTaut = (d, t) => {
    const a = clamp(d.amount != null ? d.amount : 0.6, 0.05, 1), o = N.sfx;
    const c = tone(o, t, 0.5 * (0.5 + a), { type: 'sawtooth', f: 190 + a * 60, f2: 150, gain: 0.07 * (0.4 + a), a: 0.04, lp: 1200, vib: { rate: 14, depth: 22 } });
    burst(o, t, 0.4, { kind: 'pink', ftype: 'bandpass', f: 900 + a * 600, q: 6, gain: 0.07 * a, a: 0.03 });
    if (a > 0.5) { tone(o, t, 0.12, { type: 'sine', f: 85, f2: 40, gain: 0.22 * a, a: 0.003 }); burst(o, t, 0.05, { ftype: 'highpass', f: 2500, gain: 0.12 * a, a: 0.001 }); } // snap-taut
  };
  EV.gust = (d, t) => { S.gustEv = clamp(S.gustEv + (d.amount != null ? d.amount : 0.7), 0, 1.4); };
  EV.avalanche = (d, t) => {
    const dist = clamp(d.dist != null ? d.dist : 300, 20, 2000), near = 1 - clamp(dist / 1500, 0, 0.9), o = N.sfx;
    burst(o, t, 6.5, { kind: 'brown', ftype: 'lowpass', f: 120 + near * 260, q: 0.6, gain: 0.35 + near * 0.35, a: 1.6 });
    burst(o, t + 0.4, 5.5, { kind: 'pink', ftype: 'bandpass', f: 220 + near * 500, f2: 120, q: 0.7, gain: 0.12 + near * 0.2, a: 1.8 });
    for (let i = 0; i < 14; i++) burst(o, t + 0.8 + rnd(0, 4.5), 0.18, { kind: 'brown', ftype: 'lowpass', f: rnd(120, 300), gain: 0.06 + near * 0.12, a: 0.01 });
  };
  EV.icefall = (d, t) => {
    const o = N.sfx; let out = o; let pan = null;
    if (d.pos && N.lis) { pan = makePanner(d.pos); pan.connect(N.spatial); out = pan; }
    if (d.tell) {
      // sharp overhead serac fracture crack before ice drops
      burst(out, t, 0.14, { kind: 'white', ftype: 'highpass', f: 2200, q: 0.7, gain: 0.36, a: 0.001 });
      tone(out, t, 0.28, { type: 'sine', f: 2600, f2: 700, gain: 0.1, a: 0.001 });
      if (pan && !virtual) setTimeout(() => { try { pan.disconnect(); } catch (e) { /* ignore */ } }, 900);
      return;
    }
    burst(out, t, 0.14, { kind: 'white', ftype: 'highpass', f: 1600, q: 0.5, gain: 0.48, a: 0.001 });
    tone(out, t + 0.02, 0.24, { type: 'sine', f: 140, f2: 45, gain: 0.34, a: 0.002 });
    for (let i = 0; i < 8; i++) tone(out, t + 0.12 + i * rnd(0.05, 0.09), 0.16, { type: 'sine', f: rnd(2600, 5200), gain: rnd(0.02, 0.05), a: 0.001 });
    burst(out, t + 0.3, 1.5, { kind: 'brown', ftype: 'lowpass', f: 380, q: 0.5, gain: 0.2, a: 0.25 });
    if (pan && !virtual) setTimeout(() => { try { pan.disconnect(); } catch (e) { /* ignore */ } }, 2600);
  };
  EV.o2 = (d, t) => {
    const o = N.sfx;
    tone(o, t, 0.03, { type: 'square', f: 900, gain: 0.05, a: 0.001 });   // regulator click
    if (d.on === false) return;
    burst(o, t + 0.03, 0.9, { kind: 'white', ftype: 'bandpass', f: 4500, f2: 3000, q: 0.6, gain: 0.18, a: 0.12 });
    burst(o, t + 0.03, 0.6, { kind: 'pink', ftype: 'lowpass', f: 1200, gain: 0.1, a: 0.1 });
  };
  EV.camp = (d, t) => { const o = N.sfx; [62, 66, 69, 73, 78].forEach((m, i) => bell(o, t + i * 0.13, mtof(m + 12), 2.2, 0.13, 0.7)); tone(o, t, 1.8, { type: 'sine', f: mtof(50), gain: 0.07, a: 0.2 }); };
  EV.summit = (d, t) => {
    const bus = ctx.createGain(); bus.gain.value = 1; bus.connect(N.sfx);
    const rs = ctx.createGain(); rs.gain.value = 0.65; bus.connect(rs); rs.connect(N.revIn);
    tone(bus, t, 0.9, { type: 'sine', f: 70, f2: 34, gain: 0.5, a: 0.004 }); burst(bus, t, 0.5, { kind: 'brown', ftype: 'lowpass', f: 180, gain: 0.4, a: 0.005 });
    const chords = [[62, 69, 74, 78], [67, 71, 74, 79], [62, 69, 74, 78, 81]];
    chords.forEach((ch, k) => ch.forEach((m, i) => {
      const tt = t + 0.25 + k * 0.7;
      tone(bus, tt, 1.5 + k * 0.5, { type: 'sawtooth', f: mtof(m), gain: 0.055, a: 0.06, lp: 1900, detune: (i % 2 ? 6 : -6), vib: { rate: 5.5, depth: 5 } });
      tone(bus, tt, 1.8 + k * 0.5, { type: 'sine', f: mtof(m + 12), gain: 0.03, a: 0.2 });
    }));
    [74, 78, 81, 86].forEach((m, i) => bell(bus, t + 2.0 + i * 0.16, mtof(m), 2.8, 0.1, 0.9));
    if (!virtual) setTimeout(() => { try { bus.disconnect(); rs.disconnect(); } catch (e) { /* ignore */ } }, 6500);
  };
  EV.ping = (d, t) => { const o = N.sfx; tone(o, t, 0.12, { type: 'sine', f: 880, f2: 1320, gain: 0.22, a: 0.004, glide: 0.04 }); tone(o, t + 0.1, 0.16, { type: 'sine', f: 1320, gain: 0.15, a: 0.004 }); };
  EV.jump = (d, t) => {
    const o = N.sfx;
    burst(o, t, 0.14, { kind: 'white', ftype: 'bandpass', f: 900, f2: 2200, q: 1.0, gain: 0.16, a: 0.004 });
    tone(o, t, 0.1, { type: 'triangle', f: 160, f2: 280, gain: 0.12, a: 0.004 });
  };
  EV.combo = (d, t) => {
    const o = N.sfx, n = clamp(d.combo || 1, 1, 8);
    const notes = [62, 64, 67, 69, 71, 74, 76, 79];
    const f = mtof(notes[n - 1]);
    tone(o, t, 0.22, { type: 'triangle', f, gain: 0.11, a: 0.004 });
    tone(o, t + 0.01, 0.18, { type: 'sine', f: f * 2, gain: 0.04, a: 0.004 });
  };
  EV.recover = (d, t) => {
    const o = N.sfx;
    tone(o, t, 0.12, { type: 'sine', f: 220, f2: 90, gain: 0.26, a: 0.003 });
    burst(o, t, 0.24, { kind: 'white', ftype: 'bandpass', f: 2200, f2: 1100, q: 1.2, gain: 0.22, a: 0.01 });
  };
  EV.ui = (d, t) => {
    const o = N.sfx, k = d.kind || 'click';
    if (k === 'confirm' || k === 'start') { tone(o, t, 0.1, { type: 'triangle', f: 660, gain: 0.12, a: 0.004 }); tone(o, t + 0.08, 0.16, { type: 'triangle', f: 990, gain: 0.12, a: 0.004 }); }
    else if (k === 'back') { tone(o, t, 0.1, { type: 'triangle', f: 560, gain: 0.1, a: 0.004 }); tone(o, t + 0.08, 0.14, { type: 'triangle', f: 380, gain: 0.1, a: 0.004 }); }
    else if (k === 'warn' || k === 'fakeClip') { tone(o, t, 0.12, { type: 'square', f: 330, gain: 0.07, a: 0.004, lp: 1400 }); tone(o, t + 0.17, 0.14, { type: 'square', f: 280, gain: 0.07, a: 0.004, lp: 1400 }); }
    else if (k === 'open' || k === 'clip' || k === 'reclip') { tone(o, t, 0.09, { type: 'sine', f: 1100, f2: 1680, gain: 0.12, a: 0.002 }); burst(o, t, 0.05, { ftype: 'highpass', f: 3200, gain: 0.08, a: 0.002 }); }
    else if (k === 'toggle' || k === 'tick') { tone(o, t, 0.05, { type: 'triangle', f: 740, gain: 0.1, a: 0.002 }); }
    else { burst(o, t, 0.03, { ftype: 'bandpass', f: 2800, q: 2, gain: 0.12, a: 0.001 }); tone(o, t, 0.04, { type: 'sine', f: 1250, gain: 0.08, a: 0.002 }); }
  };

  // ------------------------------------------------------------------ spatial hallucination loops
  function makePanner(pos) {
    const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 6; p.maxDistance = 250; p.rolloffFactor = 1.15;
    const x = pos.x != null ? pos.x : pos[0], y = pos.y != null ? pos.y : pos[1], z = pos.z != null ? pos.z : pos[2];
    if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z);
    return p;
  }
  const SOUNDS = {
    phone: { every: () => 3.4, play: (o, t) => { for (let k = 0; k < 2; k++) { const tt = t + k * 0.55; for (const f of [480, 620]) { const os = ctx.createOscillator(); os.type = 'sine'; os.frequency.value = f; const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, tt); g.gain.linearRampToValueAtTime(0.1, tt + 0.01); g.gain.setValueAtTime(0.1, tt + 0.42); g.gain.linearRampToValueAtTime(0.0001, tt + 0.45); const am = ctx.createOscillator(); am.frequency.value = 22; const ag = ctx.createGain(); ag.gain.value = 0.05; am.connect(ag); ag.connect(g.gain); os.connect(g); g.connect(o); os.start(tt); os.stop(tt + 0.5); am.start(tt); am.stop(tt + 0.5); clean(os, g, am, ag); } } } },
    piano: { every: () => rnd(0.28, 0.8), play: (o, t, st) => { st.i = (st.i || 0); const sc = [60, 63, 65, 67, 70, 72, 75, 77]; st.p = clamp((st.p == null ? 3 : st.p) + pick([-2, -1, -1, 1, 1, 2]), 0, sc.length - 1); const m = sc[st.p] + (Math.random() < 0.15 ? -12 : 0); const f = mtof(m); [[1, 0.16], [2, 0.06], [3, 0.03], [4.2, 0.012]].forEach(([h, a], i) => tone(o, t, 1.6 / (1 + i * 0.45), { type: 'sine', f: f * h, gain: a, a: 0.003 })); burst(o, t, 0.03, { ftype: 'bandpass', f: 1800, q: 1, gain: 0.03, a: 0.001 }); if (Math.random() < 0.3) tone(o, t, 1.0, { type: 'sine', f: mtof(m - 12), gain: 0.07, a: 0.003 }); } },
    beat: { every: () => 60 / 124, play: (o, t, st) => { st.n = (st.n || 0) + 1; const n = st.n % 4; tone(o, t, 0.26, { type: 'sine', f: 150, f2: 42, gain: 0.5, a: 0.002, glide: 0.1 }); burst(o, t + 0.242, 0.04, { ftype: 'highpass', f: 7500, gain: 0.07, a: 0.001 }); if (n === 1 || n === 3) burst(o, t, 0.14, { kind: 'white', ftype: 'bandpass', f: 1700, q: 0.8, gain: 0.18, a: 0.002 }); tone(o, t + 0.121, 0.2, { type: 'sawtooth', f: mtof([33, 33, 36, 31][n]), gain: 0.12, a: 0.005, lp: 340 }); burst(o, t + 0.121, 0.03, { ftype: 'highpass', f: 8000, gain: 0.04, a: 0.001 }); } },
    hum: { every: () => rnd(1.1, 1.7), play: (o, t, st) => { const sc = [55, 57, 59, 62, 64, 66]; st.p = clamp((st.p == null ? 2 : st.p) + pick([-1, 1, 1, -2, 0]), 0, sc.length - 1); const f = mtof(sc[st.p] + 12), d = rnd(0.9, 1.4); const lp = ctx.createBiquadFilter(); lp.type = 'bandpass'; lp.frequency.value = 520; lp.Q.value = 2.2; lp.connect(o); tone(lp, t, d, { type: 'triangle', f: f * 0.97, f2: f, gain: 0.2, a: 0.12, glide: 0.15, vib: { rate: 5.2, depth: 5 } }); tone(lp, t, d, { type: 'sine', f: f * 2, gain: 0.04, a: 0.12 }); if (!virtual) setTimeout(() => { try { lp.disconnect(); } catch (e) { /* ignore */ } }, (d + 0.4) * 1000); } },
    voices: { every: () => rnd(3.2, 6.5), play: (o, t) => { const n = 1 + (Math.random() < 0.5 ? 1 : 0); for (let k = 0; k < n; k++) { const tt = t + k * rnd(0.1, 0.3), f0 = rnd(190, 260) * (k ? 1.19 : 1), dur = 1.1; const sw = ctx.createOscillator(); sw.type = 'sawtooth'; sw.frequency.setValueAtTime(f0, tt); sw.frequency.linearRampToValueAtTime(f0 * 1.22, tt + 0.35); sw.frequency.linearRampToValueAtTime(f0 * 0.9, tt + dur); const f1 = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter(); f1.type = f2.type = 'bandpass'; f1.Q.value = 6; f2.Q.value = 7; f1.frequency.setValueAtTime(720, tt); f1.frequency.linearRampToValueAtTime(430, tt + dur); f2.frequency.setValueAtTime(1150, tt); f2.frequency.linearRampToValueAtTime(780, tt + dur); const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, tt); g.gain.linearRampToValueAtTime(0.16, tt + 0.18); g.gain.exponentialRampToValueAtTime(0.0001, tt + dur); sw.connect(f1); sw.connect(f2); f1.connect(g); f2.connect(g); g.connect(o); sw.start(tt); sw.stop(tt + dur + 0.1); clean(sw, f1, f2, g); } burst(o, t, 1.2, { kind: 'pink', ftype: 'bandpass', f: 2100, f2: 2800, q: 3, gain: 0.05, a: 0.4 }); } },
    radio: { every: () => rnd(2.2, 3.6), play: (o, t) => { const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1300; bp.Q.value = 0.7; bp.connect(o); burst(bp, t, 2.2, { kind: 'white', ftype: 'highpass', f: 900, gain: 0.07, a: 0.05 }); for (let i = 0; i < 9; i++) { const tt = t + 0.3 + i * rnd(0.09, 0.15); const sw = ctx.createOscillator(); sw.type = 'sawtooth'; sw.frequency.value = rnd(110, 150); const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = rnd(350, 850); f1.Q.value = 5; const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, tt); g.gain.linearRampToValueAtTime(0.13, tt + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.11); sw.connect(f1); f1.connect(g); g.connect(bp); sw.start(tt); sw.stop(tt + 0.14); clean(sw, f1, g); } tone(bp, t + 1.9, 0.3, { type: 'sine', f: 1500, f2: 900, gain: 0.04, a: 0.02 }); if (!virtual) setTimeout(() => { try { bp.disconnect(); } catch (e) { /* ignore */ } }, 2800); } },
    arcade: { every: () => 0.125, play: (o, t, st) => { st.n = (st.n || 0) + 1; const sc = [64, 67, 71, 72, 76, 72, 71, 67]; const m = sc[st.n % 8] + (Math.floor(st.n / 16) % 2) * 5; tone(o, t, 0.1, { type: 'square', f: mtof(m), gain: 0.05, a: 0.002, lp: 3000 }); if (st.n % 8 === 0) tone(o, t, 0.12, { type: 'square', f: mtof(m - 24), gain: 0.06, a: 0.002 }); if (Math.random() < 0.05) tone(o, t + 0.05, 0.18, { type: 'square', f: 1200, f2: 2400, gain: 0.04, a: 0.002, glide: 0.05 }); } },
    jingle: { every: () => 0.3, play: (o, t, st) => { const mel = [76, 79, 81, 79, 76, 74, 72, 74, 76, 76, 74, 74, 76, 79, 79, -1, -1, -1, -1, -1]; st.n = (st.n || 0) % mel.length; const m = mel[st.n++]; if (m > 0) { tone(o, t, 0.5, { type: 'triangle', f: mtof(m), gain: 0.09, a: 0.003 }); tone(o, t, 0.25, { type: 'sine', f: mtof(m + 12), gain: 0.03, a: 0.003 }); } } },
    bell: { every: () => 4.2, play: (o, t) => bell(o, t, 196, 4.5, 0.2, 0.4) },
    chime: { every: () => rnd(1.4, 3.2), play: (o, t) => { const n = 1 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) bell(o, t + i * rnd(0.08, 0.25), mtof(pick([79, 81, 84, 86, 88, 91])), 2.0, 0.07, 0.6); } }
  };
  const ID2SOUND = { 'pickle-lounge': 'chime', 'pickle-deckchair': 'chime', 'phone-box': 'phone', 'hotdog-cart': 'jingle', 'grand-piano': 'piano', 'knitting-granny': 'hum', 'vending-air': 'chime', 'arcade-cabinet': 'arcade', 'snowman-dj': 'beat', 'snow-lighthouse': 'bell', 'goldfish-bowl': 'chime', 'front-door': 'hum', 'whisper-wisp': 'voices', 'lost-radio': 'radio', 'false-summit-flag': 'chime' };
  EV.hallucination = (d, t) => {
    const key = d.id || d.sound || 'x', name = d.sound || ID2SOUND[d.id];
    if (d.on === false) { const h = hall.get(key); if (h) { h.g.gain.setTargetAtTime(0, t, 0.25); h.dead = t + 1.5; } return; }
    if (hall.has(key) || !name || !SOUNDS[name]) return;
    const p = makePanner(d.pos || { x: 0, y: 0, z: -10 }); const g = ctx.createGain(); g.gain.value = 0.0001; g.gain.setTargetAtTime(d.gain != null ? d.gain : 1, t, 0.4);
    g.connect(p); p.connect(N.spatial); const sd = ctx.createGain(); sd.gain.value = 0.35; p.connect(sd); sd.connect(N.revIn);
    hall.set(key, { name, p, g, sd, next: t + 0.05, st: {}, dead: 0, pos: d.pos });
  };
  function tickHall(now) {
    for (const [k, h] of hall) {
      if (h.dead && now > h.dead) { try { h.g.disconnect(); h.p.disconnect(); h.sd.disconnect(); } catch (e) { /* ignore */ } hall.delete(k); continue; }
      if (h.dead) continue;
      const S_ = SOUNDS[h.name]; let guard = 0;
      while (h.next < now + 0.35 && guard++ < 12) { S_.play(h.g, h.next, h.st); h.next += S_.every(); }
    }
  }

  // ------------------------------------------------------------------ public update / events
  const _fwd = new THREE.Vector3();
  function setListener(l) {
    if (!l || !ctx || !ctx.listener) return;
    const pos = l.pos || l.position || l; const x = pos.x != null ? pos.x : pos[0] || 0, y = pos.y != null ? pos.y : pos[1] || 0, z = pos.z != null ? pos.z : pos[2] || 0;
    let fx = 0, fy = 0, fz = -1;
    if (typeof l.getWorldDirection === 'function') { l.getWorldDirection(_fwd); fx = _fwd.x; fy = _fwd.y; fz = _fwd.z; }
    else if (l.forward) { fx = l.forward.x; fy = l.forward.y || 0; fz = l.forward.z; }
    else if (l.yaw != null) { fx = -Math.sin(l.yaw); fz = -Math.cos(l.yaw); }
    const L = ctx.listener, t = T();
    if (L.positionX) { L.positionX.setValueAtTime(x, t); L.positionY.setValueAtTime(y, t); L.positionZ.setValueAtTime(z, t); L.forwardX.setValueAtTime(fx, t); L.forwardY.setValueAtTime(fy, t); L.forwardZ.setValueAtTime(fz, t); L.upX.setValueAtTime(0, t); L.upY.setValueAtTime(1, t); L.upZ.setValueAtTime(0, t); }
    else { L.setPosition(x, y, z); L.setOrientation(fx, fy, fz, 0, 1, 0); }
    N.lis = true;
  }

  const api = {
    get context() { return ctx; },
    get master() { return N.master; },
    get analyser() { return N.analyser; },
    get isOffline() { return virtual; },
    start() {
      if (!built) build();
      if (!virtual && ctx.state === 'suspended' && ctx.resume) ctx.resume();
      if (!started) {
        started = true; const t = T();
        sched.breathNext = t + 0.5; sched.heartNext = t + 1.0; sched.musicNext = t + 0.2; sched.noteNext = t + 6;
        N.lis = true;
      }
      return api;
    },
    update(dt, listener, world) {
      if (!started) return;
      if (virtual) vt += dt;
      const t = T();
      if (world) {
        if (world.alt != null) S.alt = world.alt; if (world.hypoxia != null) S.hyp = clamp(world.hypoxia, 0, 1); if (world.stamina != null) S.stamina = world.stamina;
        S.speed = world.speed != null ? world.speed : S.speed; S.exertion = clamp(world.exertion != null ? world.exertion : (S.speed / 2.5) * 0.6 + (1 - S.stamina) * 0.5, 0, 1);
        if (world.o2Flow != null) S.o2Flow = world.o2Flow; if (world.wind != null) S.wind = world.wind; if (world.storm != null) S.storm = clamp(world.storm, 0, 1);
        S.breathPhase = world.breath != null ? world.breath : null;
      }
      setListener(listener);
      // hypoxia muffle: 20 kHz -> ~600 Hz
      const cut = 20000 * Math.pow(0.03, Math.pow(S.hyp, 0.85));
      N.muffle.frequency.setTargetAtTime(cut, t, 0.4); N.muffle2.frequency.setTargetAtTime(Math.max(900, cut * 1.6), t, 0.4);
      windTargets(dt);
      const ragged = clamp((S.hyp - 0.2) / 0.7, 0, 1);
      // breathing
      let guard = 0;
      if (S.breathPhase != null) {
        const ph = S.breathPhase; if (ph < sched.lastBreathPhase - 0.5) breath(t + 0.02, ragged, S.o2Flow, S.hyp); sched.lastBreathPhase = ph;
      } else while (sched.breathNext < t + 0.2 && guard++ < 3) { const per = breath(Math.max(sched.breathNext, t), ragged, S.o2Flow, S.hyp); sched.breathNext += per * (1 + (Math.random() - 0.5) * 0.5 * ragged); }
      // heartbeat
      guard = 0; while (sched.heartNext < t + 0.2 && guard++ < 3) { const per = heartbeat(Math.max(sched.heartNext, t), S.hyp); sched.heartNext += per || 0.5; }
      // music: pad chords + sparse notes (only while the world is calm-ish)
      if (!opts.noMusic) {
        if (sched.musicNext < t + 0.3) { pad(Math.max(sched.musicNext, t), CHORDS[sched.chordIdx++ % CHORDS.length]); sched.musicNext += 16; }
        if (sched.noteNext < t + 0.3) { note(Math.max(sched.noteNext, t)); sched.noteNext += rnd(4.5, 10); }
      }
      tickHall(t);
    },
    event(name, data = {}) {
      if (!built) return; const f = EV[name]; if (!f) return;
      if (virtual === false && ctx.state === 'suspended' && !started) return;
      f(data, T() + (data.at || 0) + 0.01);
    },
    mute(b) { muted = !!b; if (N.master) N.master.gain.setTargetAtTime(muted ? 0 : volume, T(), 0.05); },
    setVolume(v) { volume = clamp(v, 0, 1); if (N.master && !muted) N.master.gain.setTargetAtTime(volume, T(), 0.05); },
    setMusicVolume(v) { const mv = clamp(v, 0, 1); if (N.music) N.music.gain.setTargetAtTime(0.42 * mv, T(), 0.08); },
    stopAll() { for (const [k, h] of hall) { h.g.gain.setTargetAtTime(0, T(), 0.1); h.dead = T() + 0.6; } },
    stats() { return { voices, hallucinations: hall.size }; },
    events: Object.keys(EV), hallucinationSounds: Object.keys(SOUNDS)
  };
  if (ctx) { build(); }
  return api;
}
