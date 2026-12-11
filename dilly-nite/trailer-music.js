// DILLY NITE trailer - procedural score + SFX (WebAudio only, original, no samples).
// Score.schedule(ctx, dest, when, startT, { sfx }) schedules everything from film time startT onward (works for a live
// AudioContext and for an OfflineAudioContext, so the MP4 soundtrack is the exact same score).
import { BPM, BEAT, BAR, BARS, DURATION } from "./trailer-timeline.js?v=20261211164850";

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const S16 = BEAT / 4, S8 = BEAT / 2;

// C major, vi - IV - I - V (Am F C G): upbeat and bright
const ROOT = [45, 41, 48, 43];
const CHORD = [[57, 60, 64, 69], [53, 57, 60, 65], [55, 60, 64, 67], [55, 59, 62, 67]];
const HOOK = [
  [[0, 76, 1], [1, 79, 1], [2, 81, 2], [4, 79, 1], [5, 76, 1], [6, 74, 2]],
  [[0, 81, 1], [1, 79, 1], [2, 76, 2], [4, 72, 1], [5, 76, 1], [6, 79, 2]],
  [[0, 79, 1], [1, 81, 1], [2, 84, 2], [4, 81, 1], [5, 79, 1], [6, 76, 2]],
  [[0, 74, 1], [1, 76, 1], [2, 79, 2], [4, 76, 1], [5, 74, 1], [6, 79, 2]]
];
const ARP = [0, 1, 2, 3, 2, 1, 2, 1, 0, 1, 2, 3, 2, 1, 3, 2];

// which layers play in which bar
function layers(b) {
  const L = { kick: false, hat: 0, clap: false, bass: 0, arp: 0, lead: 0, pad: 0, stab: false, sub: false, roll: false, crash: false, drone: false };
  if (b < 4) { L.pad = 1; L.arp = b >= 1 ? 1 : 0; L.hat = b >= 2 ? 1 : 0; L.roll = b === 3; L.kick = b === 3; }
  else if (b < 10) { L.kick = true; L.hat = 2; L.clap = true; L.bass = 1; L.lead = b >= 6 || b === 4 ? 1 : 0; L.arp = b >= 6 ? 1 : 0; L.pad = 1; L.crash = b === 4; L.roll = b === 9; }
  else if (b < 14) { L.kick = true; L.hat = 2; L.clap = b >= 12; L.bass = 1; L.arp = 2; L.lead = b >= 12 ? 1 : 0; L.pad = 1; L.crash = b === 10; L.roll = b === 13; }
  else if (b < 18) { L.kick = true; L.hat = 3; L.clap = true; L.bass = 2; L.arp = 2; L.lead = b >= 16 ? 1 : 0; L.pad = 1; L.stab = b >= 16; L.crash = b === 14; L.roll = b === 17; }
  else if (b < 24) { L.kick = true; L.hat = 3; L.clap = true; L.bass = 2; L.arp = 2; L.lead = 2; L.pad = 1; L.stab = true; L.crash = b === 18; L.roll = b === 23; }
  else if (b < 28) { L.kick = false; L.sub = true; L.pad = 2; L.drone = true; L.arp = b >= 26 ? 3 : 0; L.hat = b >= 26 ? 1 : 0; L.roll = b === 27; L.crash = b === 24; }
  else if (b < 34) { L.kick = true; L.hat = 3; L.clap = true; L.bass = 2; L.arp = 2; L.lead = 3; L.pad = 1; L.stab = true; L.crash = b === 28 || b === 32; }
  else { L.kick = b < 37; L.hat = b < 37 ? 2 : 0; L.clap = b < 36; L.bass = b < 37 ? 1 : 0; L.arp = 1; L.lead = b < 37 ? 1 : 0; L.pad = 1; L.crash = b === 34; }
  return L;
}

// ---------------------------------------------------------------------------------------------
function makeNoise(ctx, secs = 2) {
  const n = Math.floor(ctx.sampleRate * secs), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  let a = 987654321;
  for (let i = 0; i < n; i++) { a = (Math.imul(a, 1664525) + 1013904223) | 0; d[i] = ((a >>> 8) / 8388608) - 1; }
  return buf;
}
function makeIR(ctx, secs = 2.2, decay = 3.2) {
  const n = Math.floor(ctx.sampleRate * secs), buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c); let a = 12345 + c * 777;
    for (let i = 0; i < n; i++) { a = (Math.imul(a, 1664525) + 1013904223) | 0; const r = ((a >>> 8) / 8388608) - 1; d[i] = r * Math.pow(1 - i / n, decay); }
  }
  return buf;
}

export const Score = {
  schedule(ctx, dest, when, startT = 0, opts = {}) {
    const nodes = [];
    const noiseBuf = makeNoise(ctx, 2);
    const T = (t) => when + (t - startT);               // film time -> context time
    const live = (t) => t >= startT - 0.0001;
    // ---- mix bus: dry + reverb + compressor
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 3.2; comp.attack.value = 0.004; comp.release.value = 0.2;
    const master = ctx.createGain(); master.gain.value = 0.9;
    master.connect(comp); comp.connect(dest);
    const rev = ctx.createConvolver(); rev.buffer = makeIR(ctx, 2.4, 3.0);
    const revG = ctx.createGain(); revG.gain.value = 0.28; rev.connect(revG); revG.connect(master);
    const musicBus = ctx.createGain(); musicBus.gain.value = 0.82; musicBus.connect(master);
    const musicSend = ctx.createGain(); musicSend.gain.value = 0.35; musicBus.connect(musicSend); musicSend.connect(rev);
    const sfxBus = ctx.createGain(); sfxBus.gain.value = 1.0; sfxBus.connect(master);
    const sfxSend = ctx.createGain(); sfxSend.gain.value = 0.22; sfxBus.connect(sfxSend); sfxSend.connect(rev);
    // sidechain-ish pump: music bus ducks on every kick (scheduled automation)
    const pump = ctx.createGain(); pump.gain.value = 1; pump.connect(musicBus);
    nodes.push(master, comp, rev, revG, musicBus, musicSend, sfxBus, sfxSend, pump);
    // final fade
    master.gain.setValueAtTime(0.9, T(Math.max(startT, DURATION - 1.6)));
    master.gain.linearRampToValueAtTime(0.0, T(DURATION + 0.9));

    const env = (g, t, a, d, s, r, peak, hold = 0) => {
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * s), t + a + d);
      g.gain.setValueAtTime(Math.max(0.0002, peak * s), t + a + d + hold);
      g.gain.exponentialRampToValueAtTime(0.0001, t + a + d + hold + r);
    };
    const osc = (type, f, t0, t1, out) => { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t0); o.connect(out); o.start(t0); o.stop(t1); nodes.push(o); return o; };
    const noise = (t0, t1, out, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.playbackRate.value = rate; s.connect(out); s.start(t0, 0); s.stop(t1); nodes.push(s); return s; };
    const filt = (type, f, q, out) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(out); nodes.push(b); return b; };
    const gain = (v, out) => { const g = ctx.createGain(); g.gain.value = v; g.connect(out); nodes.push(g); return g; };
    const panner = (p, out) => { if (!ctx.createStereoPanner) return out; const sp = ctx.createStereoPanner(); sp.pan.value = p; sp.connect(out); nodes.push(sp); return sp; };

    // ---------------- instruments (t = context time) ----------------
    const kick = (t, v = 1) => {
      const g = gain(0, musicBus), o = ctx.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(155, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.11); o.connect(g); o.start(t); o.stop(t + 0.4); nodes.push(o);
      env(g, t, 0.002, 0.28, 0.0006, 0.1, 0.95 * v);
      const c = gain(0, musicBus), n = filt("highpass", 2200, 0.7, c); noise(t, t + 0.03, n); env(c, t, 0.001, 0.012, 0.01, 0.02, 0.22 * v);
      pump.gain.setValueAtTime(0.5, t); pump.gain.linearRampToValueAtTime(1, t + 0.26);
    };
    const clap = (t, v = 1) => { for (let i = 0; i < 3; i++) { const g = gain(0, musicBus), f = filt("bandpass", 1500, 0.9, g); noise(t + i * 0.011, t + 0.2, f); env(g, t + i * 0.011, 0.001, i === 2 ? 0.16 : 0.01, 0.02, 0.05, 0.42 * v); } };
    const snare = (t, v = 1) => { const g = gain(0, musicBus), f = filt("highpass", 1000, 0.6, g); noise(t, t + 0.25, f); env(g, t, 0.001, 0.14, 0.01, 0.08, 0.5 * v); const o = gain(0, musicBus); osc("triangle", 190, t, t + 0.15, o).frequency.exponentialRampToValueAtTime(110, t + 0.12); env(o, t, 0.001, 0.08, 0.01, 0.05, 0.35 * v); };
    const hat = (t, v = 1, open = false) => { const g = gain(0, musicBus), f = filt("highpass", 7200, 0.8, g); noise(t, t + (open ? 0.25 : 0.06), f, 1.7); env(g, t, 0.001, open ? 0.16 : 0.03, 0.01, 0.03, 0.2 * v); };
    const bassNote = (t, m, len, v = 1, drive = 0) => {
      const g = gain(0, pump), f = filt("lowpass", 520 + drive * 420, 4, g);
      const o = osc("sawtooth", mtof(m), t, t + len + 0.1, f); f.frequency.setValueAtTime(260 + drive * 500, t); f.frequency.exponentialRampToValueAtTime(900 + drive * 900, t + 0.06); f.frequency.exponentialRampToValueAtTime(320, t + len);
      osc("sine", mtof(m - 12), t, t + len + 0.1, g);
      env(g, t, 0.004, 0.06, 0.7, 0.05, 0.4 * v, Math.max(0, len - 0.08));
    };
    const pluck = (t, m, len, v = 1, bright = 1, pan = 0) => {
      const out = panner(pan, pump), g = gain(0, out), f = filt("lowpass", 1400 * bright, 2, g);
      osc("square", mtof(m), t, t + len + 0.1, f); osc("sawtooth", mtof(m) * 1.004, t, t + len + 0.1, f);
      f.frequency.setValueAtTime(5200 * bright, t); f.frequency.exponentialRampToValueAtTime(900 * bright, t + len * 0.8);
      env(g, t, 0.003, len * 0.7, 0.05, 0.1, 0.13 * v);
    };
    const lead = (t, m, len, v = 1, oct = 0) => {
      const g = gain(0, pump), f = filt("lowpass", 4200, 1, g);
      [-7, 0, 7].forEach((c) => { const o = osc("sawtooth", mtof(m + oct), t, t + len + 0.2, f); o.detune.value = c; });
      osc("square", mtof(m + oct - 12), t, t + len + 0.2, g).detune.value = 3;
      env(g, t, 0.01, 0.1, 0.55, 0.12, 0.13 * v, Math.max(0, len - 0.12));
    };
    const pad = (t, notes, len, v = 1, dark = 0) => {
      const g = gain(0, musicBus), f = filt("lowpass", dark ? 700 : 1800, 0.8, g);
      f.frequency.setValueAtTime(dark ? 380 : 700, t); f.frequency.linearRampToValueAtTime(dark ? 900 : 2400, t + len * 0.9);
      notes.forEach((m, i) => { const o = osc("sawtooth", mtof(m - (dark ? 12 : 0)), t, t + len + 0.6, f); o.detune.value = (i % 2 ? 9 : -9); });
      env(g, t, len * 0.35, len * 0.4, 0.7, 0.5, 0.075 * v, len * 0.3);
    };
    const stab = (t, notes, v = 1) => { const g = gain(0, pump), f = filt("lowpass", 3000, 1, g); notes.forEach((m) => osc("sawtooth", mtof(m + 12), t, t + 0.2, f)); env(g, t, 0.003, 0.09, 0.05, 0.06, 0.09 * v); };
    const crash = (t, v = 1) => { const g = gain(0, musicBus), f = filt("highpass", 3800, 0.6, g); noise(t, t + 2.2, f, 1.3); env(g, t, 0.003, 1.5, 0.02, 0.6, 0.3 * v); };
    const riser = (t, dur, v = 1, teal = false) => {
      const g = gain(0, sfxBus), f = filt("bandpass", 300, 2.2, g); noise(t, t + dur + 0.1, f);
      f.frequency.setValueAtTime(teal ? 180 : 300, t); f.frequency.exponentialRampToValueAtTime(teal ? 5200 : 9000, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5 * v, t + dur);
      g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.08);
      const o = gain(0, sfxBus); const os = osc("sawtooth", 110, t, t + dur + 0.05, filt("lowpass", 2400, 1, o)); os.frequency.exponentialRampToValueAtTime(teal ? 330 : 880, t + dur);
      o.gain.setValueAtTime(0.0001, t); o.gain.exponentialRampToValueAtTime(0.1 * v, t + dur); o.gain.linearRampToValueAtTime(0.0001, t + dur + 0.05);
    };
    const subHit = (t, m, len, v = 1) => { const g = gain(0, musicBus); const o = osc("sine", mtof(m), t, t + len + 0.1, g); o.frequency.exponentialRampToValueAtTime(mtof(m) * 0.82, t + len); env(g, t, 0.01, len * 0.5, 0.2, len * 0.4, 0.8 * v); };
    const drone = (t, len, m, v = 1) => { const g = gain(0, musicBus), f = filt("lowpass", 500, 1.5, g); f.frequency.setValueAtTime(220, t); f.frequency.linearRampToValueAtTime(900, t + len); osc("sawtooth", mtof(m), t, t + len + 0.4, f).detune.value = -8; osc("sawtooth", mtof(m) * 1.5, t, t + len + 0.4, f).detune.value = 8; env(g, t, len * 0.4, len * 0.3, 0.8, 0.4, 0.12 * v, len * 0.3); };

    // ---------------- the score ----------------
    for (let b = 0; b < BARS; b++) {
      const tb = b * BAR; if (tb + BAR < startT - 0.5) continue;
      const L = layers(b), ci = b % 4, ch = CHORD[ci], root = ROOT[ci];
      const bt = (i) => tb + i * BEAT;
      const prog = b < 4 ? b / 4 : 1;
      if (L.pad) { const t = tb; if (live(t) || t + BAR > startT) pad(T(Math.max(t, startT)), ch, BAR, L.pad === 2 ? 1.2 : 1, L.pad === 2 ? 1 : 0); }
      if (L.drone) drone(T(Math.max(tb, startT)), BAR, ROOT[ci] - 12, 1);
      if (L.crash && live(tb)) crash(T(tb), b >= 28 ? 1.15 : 0.9);
      for (let i = 0; i < 4; i++) {
        const t = bt(i);
        if (L.kick && live(t) && !(b === 3 && i < 2)) kick(T(t), b >= 18 ? 1.05 : 1);
        if (L.sub && live(t) && i === 0) { subHit(T(t), ROOT[ci] - 12, BEAT * 1.5, 1); }
        if (L.sub && live(t) && i === 2 && b >= 26) subHit(T(t), ROOT[ci] - 12, BEAT * 0.8, 0.7);
        if (L.clap && (i === 1 || i === 3) && live(t)) { clap(T(t), b >= 18 ? 1.1 : 1); if (b >= 28 && i === 3 && live(t + S8)) hat(T(t + S8), 0.8, true); }
        if (L.hat === 1 && live(t + S8)) hat(T(t + S8), 0.6 + prog * 0.3);
        if (L.hat === 2) { if (live(t + S8)) hat(T(t + S8), 0.9, true); if (live(t)) hat(T(t), 0.3); }
        if (L.hat === 3) for (let k = 0; k < 4; k++) { const tt = t + k * S16; if (live(tt)) hat(T(tt), k === 2 ? 0.95 : 0.4 + (k % 2) * 0.15, k === 2); }
      }
      // bass
      if (L.bass) {
        if (L.bass === 1) for (let i = 0; i < 8; i++) { const t = tb + i * S8; if (live(t) && (i % 2 === 1 || i === 0)) bassNote(T(t), root + (i === 7 ? 12 : 0), S8 * 0.85, 1, 0); }
        else for (let i = 0; i < 16; i++) { const t = tb + i * S16; if (live(t) && i % 4 !== 0) bassNote(T(t), root + ([0, 0, 12, 0, 7, 0, 12, 0, 0, 12, 0, 7, 5, 0, 12, 7][i] || 0), S16 * 0.8, 1, 1); }
      }
      // arp
      if (L.arp) {
        const rate = L.arp === 3 ? S8 : S16, n = L.arp === 3 ? 8 : 16, bright = L.arp === 1 && b < 4 ? 0.35 + 0.15 * b : L.arp === 3 ? 0.4 + (b - 26) * 0.4 : 1;
        for (let i = 0; i < n; i++) { const t = tb + i * rate; if (!live(t)) continue; const m = ch[ARP[i] % 4] + (L.arp === 3 ? 0 : 12) + (i % 8 === 7 ? 12 : 0); pluck(T(t), m, rate * 1.6, L.arp === 2 ? 0.9 : 0.7, bright, ((i % 4) - 1.5) * 0.25); }
      }
      // lead
      if (L.lead) {
        const hook = HOOK[ci], oct = L.lead === 3 ? 0 : L.lead === 2 ? 0 : 0, v = L.lead === 3 ? 1.15 : 1;
        for (const [st, m, ln] of hook) { const t = tb + st * S8; if (live(t)) { lead(T(t), m, ln * S8 * 0.95, v, oct); if (L.lead >= 2) lead(T(t), m, ln * S8 * 0.95, 0.5, 12); } }
      }
      // off-beat stab
      if (L.stab) for (const i of [1.5, 3.5]) { const t = bt(i - 0.5) + S8 * 1; if (live(bt(i))) stab(T(bt(i)), ch.slice(0, 3), 0.9); }
      // snare roll into the next section
      if (L.roll) {
        const n = b === 3 || b === 27 ? 16 : 8, start = n === 16 ? tb : tb + BEAT * 2;
        for (let i = 0; i < n; i++) { const t = start + (n === 16 ? i * S16 : i * S16 * 2); if (live(t) && t < tb + BAR - 0.02) snare(T(t), 0.35 + 0.65 * (i / n)); }
        if (b === 27) { /* silence on the last sixteenth before the final drop */ }
      }
    }
    // ---------------- sfx ----------------
    const noiseHit = (t, a, d, f1, f2, type, v, out = sfxBus) => { const g = gain(0, out), f = filt(type, f1, 1.2, g); noise(t, t + a + d + 0.1, f); f.frequency.setValueAtTime(f1, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, f2), t + a + d); env(g, t, a, d, 0.01, 0.05, v); };
    const tone = (t, type, f1, f2, dur, v, out = sfxBus) => { const g = gain(0, out); const o = osc(type, f1, t, t + dur + 0.1, g); o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur); env(g, t, 0.003, dur * 0.8, 0.01, 0.05, v); };
    const SFXF = {
      boom: (t, v) => { tone(t, "sine", 110, 32, 0.9, 0.9 * v); noiseHit(t, 0.002, 0.5, 2400, 90, "lowpass", 0.5 * v); },
      whoosh: (t, v) => { noiseHit(t - 0.3, 0.3, 0.32, 400, 5200, "bandpass", 0.35 * v); },
      hit: (t, v) => { tone(t, "sine", 190, 50, 0.22, 0.8 * v); noiseHit(t, 0.001, 0.12, 5000, 400, "bandpass", 0.5 * v); },
      pop: (t, v) => { tone(t, "sine", 420, 900, 0.1, 0.4 * v); tone(t + 0.02, "triangle", 900, 1500, 0.08, 0.2 * v); },
      chime: (t, v, o) => { const n = (o && o.n) || 0, base = [72, 76, 79, 84, 88][n % 5]; [0, 7, 12].forEach((iv, i) => tone(t + i * 0.05, "triangle", mtof(base + iv), mtof(base + iv) * 1.002, 0.9, 0.2 * v)); },
      thunk: (t, v, o) => { const n = (o && o.n) || 0; tone(t, "triangle", 260 + (n % 4) * 28, 120, 0.12, 0.7 * v); noiseHit(t, 0.001, 0.06, 2600, 500, "bandpass", 0.35 * v); },
      shot: (t, v, o) => { noiseHit(t, 0.001, 0.09, 4800, 600, "bandpass", 0.55 * v); tone(t, "square", 340, 90, 0.06, 0.16 * v); if (o && o.big) tone(t, "sine", 120, 40, 0.3, 0.5 * v); },
      rocket: (t, v) => { noiseHit(t, 0.06, 0.55, 1600, 300, "bandpass", 0.5 * v); tone(t, "sawtooth", 140, 60, 0.5, 0.18 * v); },
      blast: (t, v) => { tone(t, "sine", 120, 28, 0.9, 0.9 * v); noiseHit(t, 0.002, 0.7, 3200, 120, "lowpass", 0.7 * v); noiseHit(t + 0.05, 0.002, 0.3, 6000, 800, "highpass", 0.25 * v); },
      elim: (t, v) => { [0, 4, 7, 12].forEach((iv, i) => tone(t + i * 0.06, "triangle", mtof(76 + iv), mtof(76 + iv) * 1.01, 0.7, 0.2 * v)); tone(t, "sine", 160, 60, 0.3, 0.6 * v); },
      sparkle: (t, v, o) => { const n = (o && o.n) || 0; for (let i = 0; i < 4; i++) tone(t + i * 0.045, "sine", mtof(88 + ((n + i * 3) % 7)), mtof(88 + ((n + i * 3) % 7)), 0.35, 0.12 * v); },
      swing: (t, v, o) => { noiseHit(t - 0.1, 0.08, 0.14, 700, 3000, "bandpass", 0.22 * v); tone(t, "triangle", 210, 90, 0.12, 0.45 * v); noiseHit(t, 0.001, 0.08, 1800, 300, "bandpass", 0.4 * v); if (o && o.crit) tone(t + 0.02, "sine", mtof(91), mtof(91), 0.4, 0.2 * v); },
      land: (t, v) => { tone(t, "sine", 120, 45, 0.18, 0.6 * v); noiseHit(t, 0.002, 0.15, 1800, 200, "lowpass", 0.35 * v); },
      win: (t, v) => { [0, 4, 7, 12, 16].forEach((iv, i) => { tone(t + i * 0.07, "sawtooth", mtof(60 + iv), mtof(60 + iv), 1.2, 0.07 * v); tone(t + i * 0.07, "triangle", mtof(72 + iv), mtof(72 + iv), 1.4, 0.12 * v); }); },
      riser: (t, v, o) => { riser(t, (o && o.dur) || 4, v * ((o && o.small) ? 0.5 : 1), o && o.teal); }
    };
    for (const e of opts.sfx || []) {
      if (e.t < startT - 0.05 && !(e.kind === "riser" && e.t + ((e.o && e.o.dur) || 4) > startT)) continue;
      const f = SFXF[e.kind]; if (!f) continue;
      const tt = Math.max(T(e.t), when);
      if (e.kind === "whoosh" && T(e.t) - 0.3 < when) continue;
      f(tt, e.vol == null ? 1 : e.vol, e.o);
    }
    return { stop() { for (const n of nodes) { try { if (n.stop) n.stop(); } catch (e) { /* already stopped */ } try { n.disconnect(); } catch (e) { /* */ } } } };
  }
};
