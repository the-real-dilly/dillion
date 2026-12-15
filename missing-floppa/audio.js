/**
 * Procedural WebAudio API engine for THE CASE OF THE MISSING FLOPPA.
 * Zero external audio files. 100% safe in headless/restricted browsers.
 */

const NOTE_FREQ = {
  C2: 65.41, Cs2: 69.30, D2: 73.42, Eb2: 77.78, E2: 82.41, F2: 87.31, Fs2: 92.50, G2: 98.00, Ab2: 103.83, A2: 110.00, Bb2: 116.54, B2: 123.47,
  C3: 130.81, Cs3: 138.59, D3: 146.83, Eb3: 155.56, E3: 164.81, F3: 174.61, Fs3: 185.00, G3: 196.00, Ab3: 207.65, A3: 220.00, Bb3: 233.08, B3: 246.94,
  C4: 261.63, Cs4: 277.18, D4: 293.66, Eb4: 311.13, E4: 329.63, F4: 349.23, Fs4: 369.99, G4: 392.00, Ab4: 415.30, A4: 440.00, Bb4: 466.16, B4: 493.88,
  C5: 523.25, Cs5: 554.37, D5: 587.33, Eb5: 622.25, E5: 659.25, F5: 698.46, Fs5: 739.99, G5: 783.99, Ab5: 830.61, A5: 880.00, Bb5: 932.33, B5: 987.77,
  C6: 1046.50, D6: 1174.66, E6: 1318.51, Fs6: 1479.98, G6: 1567.98, A6: 1760.00,
};

function clamp01(v, fallback = 1) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, n));
}

function getAudioContextCtor() {
  try {
    const g = typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : null);
    if (!g) return null;
    return g.AudioContext || g.webkitAudioContext || null;
  } catch {
    return null;
  }
}

export function createAudio() {
  let ctx = null;
  let disposed = false;

  // Gain buses
  let compressor = null;
  let masterGain = null;
  let musicDuckGain = null;
  let musicBus = null;
  let sfxBus = null;
  let ringtoneBus = null;

  // Cached noise buffers
  let whiteNoiseBuf = null;
  let rainVinylBuf = null;

  // User settings
  let masterVolume = 0.85;
  let musicVolume = 0.65;
  let muted = false;

  // Music state
  let currentMode = 'off';
  let schedulerTimer = null;
  let nextStepTime = 0;
  let stepIndex = 0;

  // Ambient rain/vinyl nodes (used in 'menu' / 'office')
  let ambientSource = null;
  let ambientGain = null;

  // Ringtone state
  let ringtoneActive = false;
  let ringtoneTimer = null;
  let ringtoneNextTime = 0;
  let ringtoneStep = 0;

  // Throttling timestamps (ms)
  let lastVoiceMs = 0;
  let lastHoverMs = 0;

  // ---------- Context Initialization & Bus Helpers ----------

  function applyGains(immediate = false) {
    if (!ctx || !masterGain || !musicBus) return;
    try {
      const now = ctx.currentTime;
      const targetMaster = muted ? 0 : masterVolume;
      const targetMusic = musicVolume;
      if (immediate) {
        masterGain.gain.setValueAtTime(targetMaster, now);
        musicBus.gain.setValueAtTime(targetMusic, now);
      } else {
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.setTargetAtTime(targetMaster, now, 0.025);
        musicBus.gain.cancelScheduledValues(now);
        musicBus.gain.setTargetAtTime(targetMusic, now, 0.04);
      }
    } catch {
      // Ignore in restricted environments
    }
  }

  function buildNoiseBuffers(audioCtx) {
    try {
      const sr = audioCtx.sampleRate || 44100;

      // 2-second white noise buffer
      const whiteLen = Math.floor(sr * 2);
      const wb = audioCtx.createBuffer(1, whiteLen, sr);
      const wData = wb.getChannelData(0);
      for (let i = 0; i < whiteLen; i++) {
        wData[i] = Math.random() * 2 - 1;
      }
      whiteNoiseBuf = wb;

      // 3-second soft rainy vinyl buffer (pink-ish rumble + gentle crackle pops)
      const rainLen = Math.floor(sr * 3);
      const rb = audioCtx.createBuffer(1, rainLen, sr);
      const rData = rb.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < rainLen; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        let sample = (b0 + b1 + b2 + white * 0.035) * 0.55;
        // Occasional subtle vinyl dust pop
        if (Math.random() < 0.00028) {
          sample += (Math.random() * 2 - 1) * 0.35;
        }
        rData[i] = Math.max(-1, Math.min(1, sample));
      }
      rainVinylBuf = rb;
    } catch {
      whiteNoiseBuf = null;
      rainVinylBuf = null;
    }
  }

  function ensureContext() {
    if (disposed) return null;
    if (ctx) return ctx;
    const AudioCtx = getAudioContextCtor();
    if (!AudioCtx) return null;

    try {
      const c = new AudioCtx();
      compressor = c.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.006;
      compressor.release.value = 0.16;

      masterGain = c.createGain();
      musicDuckGain = c.createGain();
      musicBus = c.createGain();
      sfxBus = c.createGain();
      ringtoneBus = c.createGain();

      masterGain.gain.value = muted ? 0 : masterVolume;
      musicDuckGain.gain.value = ringtoneActive ? 0.15 : 1.0;
      musicBus.gain.value = musicVolume;
      sfxBus.gain.value = 0.95;
      ringtoneBus.gain.value = 0.85;

      musicBus.connect(musicDuckGain);
      musicDuckGain.connect(compressor);
      sfxBus.connect(compressor);
      ringtoneBus.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(c.destination);

      buildNoiseBuffers(c);
      ctx = c;
      return ctx;
    } catch {
      ctx = null;
      return null;
    }
  }

  function isReady() {
    return !disposed && ctx && ctx.state === 'running';
  }

  // ---------- Low-Level Synthesis Primitives ----------

  function playRhodesChord(freqs, time, dur, vel = 0.13) {
    if (!ctx || !musicBus) return;
    try {
      const chordGain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1650, time);
      filter.frequency.exponentialRampToValueAtTime(720, time + dur);
      filter.Q.value = 0.7;

      chordGain.gain.setValueAtTime(0.0001, time);
      chordGain.gain.linearRampToValueAtTime(vel, time + 0.025);
      chordGain.gain.exponentialRampToValueAtTime(vel * 0.55, time + dur * 0.45);
      chordGain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

      filter.connect(chordGain);
      chordGain.connect(musicBus);

      freqs.forEach((f, idx) => {
        // Warm fundamental
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, time);
        osc.detune.setValueAtTime((idx % 2 === 0 ? -3 : 3), time);

        // Bell-like Rhodes tine harmonic (decays quickly)
        const tine = ctx.createOscillator();
        const tineGain = ctx.createGain();
        tine.type = 'triangle';
        tine.frequency.setValueAtTime(f * 2, time);
        tineGain.gain.setValueAtTime(0.0001, time);
        tineGain.gain.linearRampToValueAtTime(0.18, time + 0.008);
        tineGain.gain.exponentialRampToValueAtTime(0.0001, time + Math.min(0.28, dur * 0.45));

        osc.connect(filter);
        tine.connect(tineGain);
        tineGain.connect(filter);

        osc.start(time);
        tine.start(time);
        osc.stop(time + dur + 0.05);
        tine.stop(time + dur + 0.05);
      });
    } catch {}
  }

  function playUprightBass(freq, time, dur, vel = 0.24) {
    if (!ctx || !musicBus || !freq) return;
    try {
      const osc = ctx.createOscillator();
      const sub = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, time);
      sub.type = 'sine';
      sub.frequency.setValueAtTime(freq, time);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420, time);
      filter.frequency.exponentialRampToValueAtTime(160, time + dur * 0.85);

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(vel, time + 0.014);
      gain.gain.exponentialRampToValueAtTime(vel * 0.45, time + dur * 0.5);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

      osc.connect(filter);
      sub.connect(filter);
      filter.connect(gain);
      gain.connect(musicBus);

      osc.start(time);
      sub.start(time);
      osc.stop(time + dur + 0.04);
      sub.stop(time + dur + 0.04);
    } catch {}
  }

  function playBrushRide(time, vel = 0.032, open = false) {
    if (!ctx || !musicBus || !whiteNoiseBuf) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = whiteNoiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(open ? 6800 : 8200, time);
      hp.Q.value = 1.4;

      const gain = ctx.createGain();
      const d = open ? 0.16 : 0.065;
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(vel, time + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + d);

      src.connect(hp);
      hp.connect(gain);
      gain.connect(musicBus);

      const offset = Math.random() * 1.4;
      src.start(time, offset, d + 0.02);
    } catch {}
  }

  function playPizzicato(freq, time, dur = 0.22, vel = 0.16) {
    if (!ctx || !musicBus || !freq) return;
    try {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      // Slight pitch pluck snap
      osc.frequency.setValueAtTime(freq * 1.03, time);
      osc.frequency.exponentialRampToValueAtTime(freq, time + 0.018);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2400, time);
      filter.frequency.exponentialRampToValueAtTime(520, time + dur);

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(vel, time + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(musicBus);

      osc.start(time);
      osc.stop(time + dur + 0.03);
    } catch {}
  }

  function playWoodTick(time, high = false, vel = 0.055) {
    if (!ctx || !musicBus) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const f = high ? 1180 : 790;
      osc.frequency.setValueAtTime(f, time);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, time + 0.035);

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(vel, time + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.04);

      osc.connect(gain);
      gain.connect(musicBus);

      osc.start(time);
      osc.stop(time + 0.045);
    } catch {}
  }

  function playSynthPulse(freq, time, dur, cutoff = 520, vel = 0.17) {
    if (!ctx || !musicBus || !freq) return;
    try {
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, time);
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(freq * 0.5, time);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cutoff * 1.4, time);
      filter.frequency.exponentialRampToValueAtTime(Math.max(110, cutoff * 0.45), time + dur);
      filter.Q.value = 4.2;

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(vel, time + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(musicBus);

      osc.start(time);
      osc2.start(time);
      osc.stop(time + dur + 0.04);
      osc2.stop(time + dur + 0.04);
    } catch {}
  }

  function playPadSwell(freqs, time, dur, vel = 0.085, bright = false) {
    if (!ctx || !musicBus) return;
    try {
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(bright ? 1900 : 880, time);
      filter.frequency.linearRampToValueAtTime(bright ? 2600 : 1200, time + dur * 0.5);
      filter.frequency.linearRampToValueAtTime(bright ? 1100 : 620, time + dur);

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(vel, time + dur * 0.28);
      gain.gain.linearRampToValueAtTime(vel * 0.78, time + dur * 0.75);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

      filter.connect(gain);
      gain.connect(musicBus);

      freqs.forEach((f, i) => {
        const osc = ctx.createOscillator();
        osc.type = bright ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(f, time);
        osc.detune.setValueAtTime(i % 2 === 0 ? -6 : 6, time);
        osc.connect(filter);
        osc.start(time);
        osc.stop(time + dur + 0.05);
      });
    } catch {}
  }

  function playSonarPing(freq, time, vel = 0.075) {
    if (!ctx || !musicBus) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, time);

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(vel, time + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 1.15);

      osc.connect(gain);
      gain.connect(musicBus);

      osc.start(time);
      osc.stop(time + 1.2);
    } catch {}
  }

  // ---------- Ambient Rain / Vinyl Texture ----------

  function startRainVinyl(level = 0.095) {
    if (!ctx || !musicBus || !rainVinylBuf) return;
    if (ambientSource) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = rainVinylBuf;
      src.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 950;
      bp.Q.value = 0.45;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2600;

      const g = ctx.createGain();
      const now = ctx.currentTime;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(level, now + 0.9);

      src.connect(bp);
      bp.connect(lp);
      lp.connect(g);
      g.connect(musicBus);

      src.start(now);
      ambientSource = src;
      ambientGain = g;
    } catch {}
  }

  function stopRainVinyl() {
    if (!ambientSource) return;
    try {
      const src = ambientSource;
      const g = ambientGain;
      ambientSource = null;
      ambientGain = null;
      if (ctx && g) {
        const now = ctx.currentTime;
        g.gain.cancelScheduledValues(now);
        g.gain.setTargetAtTime(0.0001, now, 0.08);
        setTimeout(() => {
          try { src.stop(); } catch {}
          try { src.disconnect(); } catch {}
        }, 320);
      } else {
        try { src.stop(); } catch {}
      }
    } catch {
      ambientSource = null;
      ambientGain = null;
    }
  }

  // ---------- Music Mode Sequencers ----------

  // 1. Noir Detective Jazz ('menu' / 'office') — 8th-note steps (32 steps = 4 bars)
  const NOIR_CHORDS = [
    // Bar 1: Dm9
    [NOTE_FREQ.D3, NOTE_FREQ.F3, NOTE_FREQ.A3, NOTE_FREQ.C4, NOTE_FREQ.E4],
    // Bar 2: G13
    [NOTE_FREQ.G3, NOTE_FREQ.B3, NOTE_FREQ.F4, NOTE_FREQ.E4],
    // Bar 3: Gm9
    [NOTE_FREQ.G3, NOTE_FREQ.Bb3, NOTE_FREQ.D4, NOTE_FREQ.F4, NOTE_FREQ.A4],
    // Bar 4: A7#5 / A7b9 noir turnaround
    [NOTE_FREQ.A3, NOTE_FREQ.Cs4, NOTE_FREQ.G4, NOTE_FREQ.Bb4],
  ];
  const NOIR_BASS = [
    // Bar 1 (quarter notes on steps 0,2,4,6)
    NOTE_FREQ.D2, null, NOTE_FREQ.F2, null, NOTE_FREQ.A2, null, NOTE_FREQ.Ab2, null,
    // Bar 2
    NOTE_FREQ.G2, null, NOTE_FREQ.B2, null, NOTE_FREQ.D3, null, NOTE_FREQ.Ab2, null,
    // Bar 3
    NOTE_FREQ.G2, null, NOTE_FREQ.Bb2, null, NOTE_FREQ.D3, null, NOTE_FREQ.Eb3, null,
    // Bar 4
    NOTE_FREQ.A2, null, NOTE_FREQ.E2, null, NOTE_FREQ.G2, null, NOTE_FREQ.Cs2, null,
  ];
  const NOIR_MELODY = [
    null, null, null, NOTE_FREQ.A4, null, null, NOTE_FREQ.F4, null,
    NOTE_FREQ.E4, null, null, null, null, NOTE_FREQ.D4, null, null,
    null, null, NOTE_FREQ.Bb4, null, NOTE_FREQ.A4, null, NOTE_FREQ.G4, null,
    NOTE_FREQ.E4, null, null, NOTE_FREQ.G4, null, null, null, null,
  ];

  // 2. Playful Sly Pizzicato Mystery ('apt' / 'bingus') — 8th-note steps (32 steps = 4 bars)
  const APT_BASS = [
    NOTE_FREQ.C2, null, NOTE_FREQ.G2, null, NOTE_FREQ.Eb2, null, NOTE_FREQ.F2, NOTE_FREQ.Fs2,
    NOTE_FREQ.G2, null, NOTE_FREQ.Ab2, null, NOTE_FREQ.G2, null, NOTE_FREQ.Eb2, null,
    NOTE_FREQ.F2, null, NOTE_FREQ.C3, null, NOTE_FREQ.Ab2, null, NOTE_FREQ.F2, null,
    NOTE_FREQ.G2, null, NOTE_FREQ.B2, null, NOTE_FREQ.D3, null, NOTE_FREQ.G2, null,
  ];
  const APT_PLUCK = [
    null, NOTE_FREQ.G4, null, NOTE_FREQ.Eb4, null, NOTE_FREQ.C5, null, null,
    NOTE_FREQ.B4, null, NOTE_FREQ.G4, null, null, NOTE_FREQ.Ab4, NOTE_FREQ.G4, null,
    null, NOTE_FREQ.Ab4, null, NOTE_FREQ.F4, null, NOTE_FREQ.C5, null, NOTE_FREQ.Bb4,
    NOTE_FREQ.B4, null, NOTE_FREQ.D5, null, NOTE_FREQ.G4, null, null, NOTE_FREQ.G4,
  ];
  const APT_HARMONY = [
    NOTE_FREQ.Eb4, null, null, null, NOTE_FREQ.G4, null, null, null,
    NOTE_FREQ.D4, null, null, null, NOTE_FREQ.F4, null, null, null,
    NOTE_FREQ.C4, null, null, null, NOTE_FREQ.Eb4, null, null, null,
    NOTE_FREQ.D4, null, null, null, NOTE_FREQ.F4, null, null, null,
  ];

  // 3. Suspenseful Synth-Noir ('lab' / 'underground') — 16th/8th hybrid (32 steps)
  const LAB_BASS = [
    NOTE_FREQ.Fs2, NOTE_FREQ.Fs2, null, NOTE_FREQ.Fs2, NOTE_FREQ.A2, null, NOTE_FREQ.Fs2, null,
    NOTE_FREQ.G2, NOTE_FREQ.G2, null, NOTE_FREQ.G2, NOTE_FREQ.Fs2, null, NOTE_FREQ.E2, null,
    NOTE_FREQ.Fs2, NOTE_FREQ.Fs2, null, NOTE_FREQ.Fs2, NOTE_FREQ.Cs3, null, NOTE_FREQ.B2, null,
    NOTE_FREQ.Cs2, null, NOTE_FREQ.Cs2, NOTE_FREQ.E2, NOTE_FREQ.Fs2, null, NOTE_FREQ.G2, null,
  ];
  const LAB_PADS = [
    [NOTE_FREQ.Fs3, NOTE_FREQ.Cs4, NOTE_FREQ.A4],
    [NOTE_FREQ.G3, NOTE_FREQ.D4, NOTE_FREQ.B4],
    [NOTE_FREQ.Fs3, NOTE_FREQ.A3, NOTE_FREQ.E4],
    [NOTE_FREQ.Cs3, NOTE_FREQ.G3, NOTE_FREQ.B3],
  ];

  // 4. Triumphant Finale ('finale') — 8th-note steps (32 steps = 4 bars)
  const FINALE_CHORDS = [
    [NOTE_FREQ.B3, NOTE_FREQ.D4, NOTE_FREQ.Fs4, NOTE_FREQ.A4], // Bm7
    [NOTE_FREQ.G3, NOTE_FREQ.B3, NOTE_FREQ.D4, NOTE_FREQ.Fs4], // Gmaj7
    [NOTE_FREQ.D3, NOTE_FREQ.Fs3, NOTE_FREQ.A3, NOTE_FREQ.Cs4, NOTE_FREQ.E4], // Dmaj9
    [NOTE_FREQ.A3, NOTE_FREQ.Cs4, NOTE_FREQ.E4, NOTE_FREQ.G4], // A7
  ];
  const FINALE_BASS = [
    NOTE_FREQ.B2, null, null, NOTE_FREQ.Fs2, NOTE_FREQ.B2, null, NOTE_FREQ.A2, null,
    NOTE_FREQ.G2, null, null, NOTE_FREQ.D2, NOTE_FREQ.G2, null, NOTE_FREQ.A2, null,
    NOTE_FREQ.D2, null, null, NOTE_FREQ.A2, NOTE_FREQ.D3, null, NOTE_FREQ.Cs3, null,
    NOTE_FREQ.A2, null, NOTE_FREQ.E2, null, NOTE_FREQ.A2, null, NOTE_FREQ.Cs3, null,
  ];
  const FINALE_ARP = [
    NOTE_FREQ.Fs5, null, NOTE_FREQ.D5, NOTE_FREQ.Fs5, NOTE_FREQ.A5, null, NOTE_FREQ.Fs5, null,
    NOTE_FREQ.G5, null, NOTE_FREQ.D5, NOTE_FREQ.G5, NOTE_FREQ.B5, null, NOTE_FREQ.A5, null,
    NOTE_FREQ.Fs5, null, NOTE_FREQ.A5, NOTE_FREQ.D6, NOTE_FREQ.Cs6, null, NOTE_FREQ.A5, null,
    NOTE_FREQ.E5, null, NOTE_FREQ.A5, NOTE_FREQ.Cs6, NOTE_FREQ.E6, null, null, null,
  ];

  function getStepDuration(mode, step) {
    if (mode === 'menu' || mode === 'office') {
      // ~78 BPM swung 8th notes
      const base = 60 / 78 / 2;
      const swing = (step % 2 === 0) ? 1.18 : 0.82;
      return base * swing;
    }
    if (mode === 'apt' || mode === 'bingus') {
      // ~112 BPM playful 8th notes with tiny bounce
      const base = 60 / 112 / 2;
      const swing = (step % 2 === 0) ? 1.08 : 0.92;
      return base * swing;
    }
    if (mode === 'lab' || mode === 'underground') {
      // ~98 BPM tight straight 8th-note pulse
      return 60 / 98 / 2;
    }
    if (mode === 'finale') {
      // ~104 BPM triumphant 8th notes
      return 60 / 104 / 2;
    }
    return 0.35;
  }

  function scheduleMusicStep(mode, step, time) {
    const s = step % 32;
    const bar = Math.floor(s / 8);

    if (mode === 'menu' || mode === 'office') {
      const isOffice = mode === 'office';
      // Warm Rhodes chords on bar downbeats + gentle syncopated comp on beat 3.5
      if (s % 8 === 0) {
        playRhodesChord(NOIR_CHORDS[bar], time, 2.35, isOffice ? 0.12 : 0.105);
      } else if (s % 8 === 5) {
        playRhodesChord(NOIR_CHORDS[bar].slice(1), time, 0.95, 0.065);
      }

      // Soft upright walking bass
      const bassNote = NOIR_BASS[s];
      if (bassNote && (isOffice || s % 4 === 0)) {
        playUprightBass(bassNote, time, 0.62, isOffice ? 0.23 : 0.17);
      }

      // Sparse noir vibes/Rhodes melody
      const mel = NOIR_MELODY[s];
      if (mel) {
        playRhodesChord([mel], time, 1.1, 0.075);
      }

      // Brushed jazz ride pattern (stronger in 'office', ultra-subtle in 'menu')
      if (s % 2 === 0) {
        playBrushRide(time, isOffice ? 0.032 : 0.016, s % 8 === 4);
      } else if (s % 4 === 3 && isOffice) {
        playBrushRide(time, 0.022, false);
      }
      return;
    }

    if (mode === 'apt' || mode === 'bingus') {
      const bass = APT_BASS[s];
      if (bass) {
        playUprightBass(bass, time, 0.24, 0.21);
      }
      const pluck = APT_PLUCK[s];
      if (pluck) {
        playPizzicato(pluck, time, 0.22, 0.14);
      }
      const harm = APT_HARMONY[s];
      if (harm) {
        playPizzicato(harm, time, 0.28, 0.085);
      }
      // Sneaky woodblock ticks
      if (s % 4 === 2) {
        playWoodTick(time, s % 8 === 6, 0.048);
      }
      return;
    }

    if (mode === 'lab' || mode === 'underground') {
      const bass = LAB_BASS[s];
      if (bass) {
        // Slowly breathing filter cutoff
        const cutoff = 320 + Math.sin(step * 0.22) * 180 + (s % 8 === 0 ? 180 : 0);
        playSynthPulse(bass, time, 0.26, cutoff, 0.17);
      }
      if (s % 8 === 0) {
        playPadSwell(LAB_PADS[bar], time, 2.5, 0.075, false);
      }
      // Occasional eerie sonar ping
      if (s === 6) {
        playSonarPing(NOTE_FREQ.Cs6, time, 0.055);
      } else if (s === 22) {
        playSonarPing(NOTE_FREQ.G5, time, 0.05);
      }
      return;
    }

    if (mode === 'finale') {
      if (s % 8 === 0) {
        playRhodesChord(FINALE_CHORDS[bar], time, 2.1, 0.125);
        playPadSwell(FINALE_CHORDS[bar], time, 2.2, 0.08, true);
      } else if (s % 8 === 4) {
        playRhodesChord(FINALE_CHORDS[bar], time, 1.0, 0.08);
      }
      const bass = FINALE_BASS[s];
      if (bass) {
        playUprightBass(bass, time, 0.52, 0.24);
      }
      const arp = FINALE_ARP[s];
      if (arp) {
        playPizzicato(arp, time, 0.34, 0.105);
      }
      if (s % 2 === 0) {
        playBrushRide(time, 0.028, s % 8 === 0);
      }
    }
  }

  function startMusicScheduler() {
    stopMusicScheduler();
    if (!isReady() || currentMode === 'off') return;

    if (currentMode === 'menu' || currentMode === 'office') {
      startRainVinyl(currentMode === 'office' ? 0.095 : 0.075);
    } else {
      stopRainVinyl();
    }

    nextStepTime = ctx.currentTime + 0.05;
    schedulerTimer = setInterval(() => {
      if (!isReady() || currentMode === 'off') return;
      try {
        const horizon = ctx.currentTime + 0.22;
        let guard = 0;
        while (nextStepTime < horizon && guard < 12) {
          scheduleMusicStep(currentMode, stepIndex, nextStepTime);
          nextStepTime += getStepDuration(currentMode, stepIndex);
          stepIndex = (stepIndex + 1) % 256;
          guard++;
        }
      } catch {}
    }, 80);
  }

  function stopMusicScheduler() {
    if (schedulerTimer !== null) {
      clearInterval(schedulerTimer);
      schedulerTimer = null;
    }
  }

  // ---------- Iconic "JOHN PORK IS CALLING" Polyphonic Ringtone ----------

  // 24-step catchy cheesy smartphone polyphonic marimba/FM-bell hook + vibrate gap
  const RINGTONE_LEAD = [
    NOTE_FREQ.E5, NOTE_FREQ.G5, NOTE_FREQ.A5, null,
    NOTE_FREQ.G5, NOTE_FREQ.E5, NOTE_FREQ.C5, null,
    NOTE_FREQ.D5, NOTE_FREQ.F5, NOTE_FREQ.A5, NOTE_FREQ.G5,
    NOTE_FREQ.E5, null, NOTE_FREQ.C5, NOTE_FREQ.D5,
    NOTE_FREQ.E5, NOTE_FREQ.G5, NOTE_FREQ.C6, NOTE_FREQ.B5,
    NOTE_FREQ.A5, NOTE_FREQ.G5, NOTE_FREQ.E5, null,
    // Vibrate pause (steps 24..31)
    null, null, null, null, null, null, null, null,
  ];
  const RINGTONE_HARM = [
    NOTE_FREQ.C5, NOTE_FREQ.E5, NOTE_FREQ.F5, null,
    NOTE_FREQ.E5, NOTE_FREQ.C5, NOTE_FREQ.G4, null,
    NOTE_FREQ.B4, NOTE_FREQ.D5, NOTE_FREQ.F5, NOTE_FREQ.E5,
    NOTE_FREQ.C5, null, NOTE_FREQ.G4, NOTE_FREQ.B4,
    NOTE_FREQ.C5, NOTE_FREQ.E5, NOTE_FREQ.G5, NOTE_FREQ.G5,
    NOTE_FREQ.F5, NOTE_FREQ.E5, NOTE_FREQ.C5, null,
    null, null, null, null, null, null, null, null,
  ];
  const RINGTONE_BASS = [
    NOTE_FREQ.C4, null, NOTE_FREQ.G3, null,
    NOTE_FREQ.C4, null, NOTE_FREQ.G3, null,
    NOTE_FREQ.G3, null, NOTE_FREQ.D4, null,
    NOTE_FREQ.C4, null, NOTE_FREQ.G3, null,
    NOTE_FREQ.C4, null, NOTE_FREQ.E4, null,
    NOTE_FREQ.F4, null, NOTE_FREQ.C4, null,
    null, null, null, null, null, null, null, null,
  ];

  function playRingBell(freq, time, dur = 0.17, vel = 0.16) {
    if (!ctx || !ringtoneBus || !freq) return;
    try {
      // Bright polyphonic FM-marimba/chime tone
      const carrier = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const gain = ctx.createGain();

      carrier.type = 'sine';
      carrier.frequency.setValueAtTime(freq, time);

      mod.type = 'triangle';
      mod.frequency.setValueAtTime(freq * 3, time);
      modGain.gain.setValueAtTime(freq * 0.85, time);
      modGain.gain.exponentialRampToValueAtTime(1, time + dur * 0.65);

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(vel, time + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(gain);
      gain.connect(ringtoneBus);

      carrier.start(time);
      mod.start(time);
      carrier.stop(time + dur + 0.03);
      mod.stop(time + dur + 0.03);
    } catch {}
  }

  function playPhoneVibrate(time, dur = 0.24) {
    if (!ctx || !ringtoneBus) return;
    try {
      const o1 = ctx.createOscillator();
      const o2 = ctx.createOscillator();
      const g = ctx.createGain();
      o1.type = 'sawtooth';
      o2.type = 'triangle';
      o1.frequency.setValueAtTime(138, time);
      o2.frequency.setValueAtTime(145, time);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 340;

      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(0.095, time + 0.015);
      g.gain.setValueAtTime(0.095, time + dur - 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

      o1.connect(lp);
      o2.connect(lp);
      lp.connect(g);
      g.connect(ringtoneBus);

      o1.start(time);
      o2.start(time);
      o1.stop(time + dur + 0.02);
      o2.stop(time + dur + 0.02);
    } catch {}
  }

  function startRingtoneLoop() {
    stopRingtoneLoop(false);
    if (!isReady() || !ringtoneActive) return;

    try {
      const now = ctx.currentTime;
      musicDuckGain.gain.cancelScheduledValues(now);
      musicDuckGain.gain.setTargetAtTime(0.14, now, 0.06);
      ringtoneBus.gain.cancelScheduledValues(now);
      ringtoneBus.gain.setTargetAtTime(0.85, now, 0.02);
    } catch {}

    ringtoneStep = 0;
    ringtoneNextTime = ctx.currentTime + 0.04;
    const stepDur = 60 / 156 / 2; // bouncy ~156 BPM 8th notes

    ringtoneTimer = setInterval(() => {
      if (!isReady() || !ringtoneActive) return;
      try {
        const horizon = ctx.currentTime + 0.2;
        let guard = 0;
        while (ringtoneNextTime < horizon && guard < 10) {
          const s = ringtoneStep % 32;
          if (RINGTONE_LEAD[s]) playRingBell(RINGTONE_LEAD[s], ringtoneNextTime, 0.19, 0.18);
          if (RINGTONE_HARM[s]) playRingBell(RINGTONE_HARM[s], ringtoneNextTime, 0.16, 0.10);
          if (RINGTONE_BASS[s]) playRingBell(RINGTONE_BASS[s], ringtoneNextTime, 0.20, 0.11);
          // Classic double-buzz vibration during the gap
          if (s === 25 || s === 28) {
            playPhoneVibrate(ringtoneNextTime, 0.22);
          }
          ringtoneNextTime += stepDur;
          ringtoneStep = (ringtoneStep + 1) % 32;
          guard++;
        }
      } catch {}
    }, 60);
  }

  function stopRingtoneLoop(unduck = true) {
    if (ringtoneTimer !== null) {
      clearInterval(ringtoneTimer);
      ringtoneTimer = null;
    }
    if (ctx && ringtoneBus && musicDuckGain) {
      try {
        const now = ctx.currentTime;
        if (unduck) {
          ringtoneBus.gain.cancelScheduledValues(now);
          ringtoneBus.gain.setTargetAtTime(0.0001, now, 0.02);
          musicDuckGain.gain.cancelScheduledValues(now);
          musicDuckGain.gain.setTargetAtTime(1.0, now, 0.12);
        }
      } catch {}
    }
  }

  // ---------- SFX Helpers & Library ----------

  function tone({
    type = 'sine',
    freq = 440,
    endFreq = null,
    start = 0,
    dur = 0.1,
    vol = 0.2,
    attack = 0.005,
    filterType = null,
    filterFreq = 2000,
    filterQ = 1,
  }) {
    if (!ctx || !sfxBus) return;
    try {
      const t0 = ctx.currentTime + start;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (endFreq !== null && endFreq > 0) {
        osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + dur);
      }

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(vol, t0 + Math.min(attack, dur * 0.4));
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      if (filterType) {
        const f = ctx.createBiquadFilter();
        f.type = filterType;
        f.frequency.setValueAtTime(filterFreq, t0);
        f.Q.value = filterQ;
        osc.connect(f);
        f.connect(gain);
      } else {
        osc.connect(gain);
      }

      gain.connect(sfxBus);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    } catch {}
  }

  function noiseBurst({
    start = 0,
    dur = 0.12,
    vol = 0.18,
    attack = 0.005,
    filterType = 'bandpass',
    filterFreq = 1200,
    endFilterFreq = null,
    filterQ = 1.0,
  }) {
    if (!ctx || !sfxBus || !whiteNoiseBuf) return;
    try {
      const t0 = ctx.currentTime + start;
      const src = ctx.createBufferSource();
      src.buffer = whiteNoiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = filterType;
      f.frequency.setValueAtTime(filterFreq, t0);
      if (endFilterFreq !== null && endFilterFreq > 0) {
        f.frequency.exponentialRampToValueAtTime(endFilterFreq, t0 + dur);
      }
      f.Q.value = filterQ;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(vol, t0 + Math.min(attack, dur * 0.4));
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      src.connect(f);
      f.connect(gain);
      gain.connect(sfxBus);

      const offset = Math.random() * 1.2;
      src.start(t0, offset, dur + 0.03);
    } catch {}
  }

  const VOICE_PROFILES = {
    big_floppa: { type: 'sawtooth', base: 142, endMul: 0.88, dur: 0.075, vol: 0.12, filter: 420, q: 2.2 },
    john_pork: { type: 'sawtooth', base: 310, endMul: 1.24, dur: 0.068, vol: 0.11, filter: 1150, q: 4.5 },
    bingus: { type: 'sine', base: 560, endMul: 1.18, dur: 0.055, vol: 0.10, filter: 2200, q: 1.2 },
    tim_cheese: { type: 'triangle', base: 430, endMul: 1.12, dur: 0.06, vol: 0.10, filter: 1650, q: 3.0 },
    detective_pig: { type: 'triangle', base: 185, endMul: 0.92, dur: 0.072, vol: 0.12, filter: 620, q: 2.0 },
    big_sahnr: { type: 'sawtooth', base: 118, endMul: 0.94, dur: 0.085, vol: 0.13, filter: 380, q: 2.8 },
    caller: { type: 'square', base: 370, endMul: 1.04, dur: 0.052, vol: 0.075, filter: 1450, q: 5.0, bandpass: true },
    player: { type: 'triangle', base: 255, endMul: 1.03, dur: 0.058, vol: 0.10, filter: 980, q: 1.4 },
  };

  function playVoiceBlip(opts = {}) {
    const nowMs = Date.now();
    if (nowMs - lastVoiceMs < 32) return;
    lastVoiceMs = nowMs;

    const rawChar = String(
      opts.character ?? opts.char ?? opts.speaker ?? opts.voice ?? 'player'
    ).toLowerCase().replace(/[\s-]+/g, '_');

    const p = VOICE_PROFILES[rawChar] || VOICE_PROFILES.player;
    const jitter = 0.93 + Math.random() * 0.15;
    const pitchScale = Number.isFinite(opts.pitch) ? opts.pitch : 1;
    const f0 = p.base * jitter * pitchScale;

    tone({
      type: p.type,
      freq: f0,
      endFreq: Math.max(40, f0 * p.endMul),
      dur: p.dur,
      vol: p.vol * clamp01(opts.volume ?? 1, 1),
      attack: 0.006,
      filterType: p.bandpass ? 'bandpass' : 'lowpass',
      filterFreq: p.filter,
      filterQ: p.q,
    });
  }

  function playSfx(name, opts = {}) {
    if (disposed || !name) return;
    // Try to resume lazily if already created, but never throw
    if (!ctx) ensureContext();
    if (!isReady()) return;

    const volScale = clamp01(opts && opts.volume !== undefined ? opts.volume : 1, 1);

    switch (String(name).toLowerCase()) {
      case 'click': {
        tone({ type: 'triangle', freq: 680, endFreq: 260, dur: 0.042, vol: 0.14 * volScale, attack: 0.002 });
        noiseBurst({ dur: 0.018, vol: 0.07 * volScale, filterType: 'highpass', filterFreq: 2400 });
        break;
      }

      case 'hover': {
        const nowMs = Date.now();
        if (nowMs - lastHoverMs < 30) return;
        lastHoverMs = nowMs;
        tone({ type: 'sine', freq: 520, endFreq: 660, dur: 0.032, vol: 0.045 * volScale, attack: 0.004 });
        break;
      }

      case 'pickup': {
        tone({ type: 'triangle', freq: NOTE_FREQ.D5, endFreq: NOTE_FREQ.E5, start: 0, dur: 0.09, vol: 0.16 * volScale });
        tone({ type: 'sine', freq: NOTE_FREQ.A5, start: 0.065, dur: 0.16, vol: 0.17 * volScale });
        break;
      }

      case 'combine': {
        const notes = [NOTE_FREQ.D5, NOTE_FREQ.Fs5, NOTE_FREQ.A5, NOTE_FREQ.D6];
        notes.forEach((f, i) => {
          tone({ type: 'triangle', freq: f, start: i * 0.06, dur: 0.22, vol: (0.14 + i * 0.01) * volScale });
        });
        break;
      }

      case 'door': {
        // Wooden creak + solid latch thud
        tone({ type: 'sawtooth', freq: 195, endFreq: 310, start: 0, dur: 0.18, vol: 0.09 * volScale, filterType: 'bandpass', filterFreq: 520, filterQ: 4 });
        tone({ type: 'sine', freq: 115, endFreq: 48, start: 0.16, dur: 0.14, vol: 0.24 * volScale, attack: 0.003 });
        noiseBurst({ start: 0.16, dur: 0.07, vol: 0.14 * volScale, filterType: 'lowpass', filterFreq: 650 });
        break;
      }

      case 'unlock': {
        // Metallic clicks + bolt release chime
        noiseBurst({ start: 0, dur: 0.025, vol: 0.12 * volScale, filterType: 'bandpass', filterFreq: 3200, filterQ: 3 });
        tone({ type: 'square', freq: 1250, endFreq: 900, start: 0.045, dur: 0.04, vol: 0.07 * volScale, filterType: 'bandpass', filterFreq: 1800 });
        tone({ type: 'triangle', freq: NOTE_FREQ.A5, start: 0.11, dur: 0.18, vol: 0.15 * volScale });
        tone({ type: 'sine', freq: NOTE_FREQ.E6, start: 0.17, dur: 0.24, vol: 0.13 * volScale });
        break;
      }

      case 'error': {
        // Soft noir muted-trombone "nope"
        tone({ type: 'sawtooth', freq: 215, endFreq: 185, start: 0, dur: 0.12, vol: 0.12 * volScale, filterType: 'lowpass', filterFreq: 540, filterQ: 2 });
        tone({ type: 'sawtooth', freq: 175, endFreq: 138, start: 0.11, dur: 0.20, vol: 0.13 * volScale, filterType: 'lowpass', filterFreq: 460, filterQ: 2 });
        break;
      }

      case 'clue': {
        // Dramatic noir detective minor-9th discovery sting
        const chord = [NOTE_FREQ.D4, NOTE_FREQ.F4, NOTE_FREQ.A4, NOTE_FREQ.C5, NOTE_FREQ.E5];
        chord.forEach((f, i) => {
          tone({
            type: i === 0 ? 'triangle' : 'sine',
            freq: f,
            start: i * 0.045,
            dur: 0.72,
            vol: 0.11 * volScale,
            attack: 0.012,
          });
        });
        tone({ type: 'sine', freq: NOTE_FREQ.D3, start: 0, dur: 0.65, vol: 0.15 * volScale, attack: 0.015 });
        break;
      }

      case 'camera': {
        // Mechanical shutter snap + subtle flash capacitor pop/whine
        noiseBurst({ start: 0, dur: 0.032, vol: 0.24 * volScale, filterType: 'bandpass', filterFreq: 2800, filterQ: 1.2 });
        noiseBurst({ start: 0.042, dur: 0.028, vol: 0.18 * volScale, filterType: 'highpass', filterFreq: 1900 });
        tone({ type: 'sine', freq: 1800, endFreq: 4200, start: 0.06, dur: 0.26, vol: 0.035 * volScale, attack: 0.04 });
        break;
      }

      case 'paper': {
        // Crisp filtered noise page rustle
        noiseBurst({ start: 0, dur: 0.11, vol: 0.14 * volScale, attack: 0.015, filterType: 'bandpass', filterFreq: 1800, endFilterFreq: 3100, filterQ: 1.4 });
        noiseBurst({ start: 0.06, dur: 0.13, vol: 0.10 * volScale, attack: 0.02, filterType: 'highpass', filterFreq: 2200 });
        break;
      }

      case 'phone_accept': {
        tone({ type: 'sine', freq: NOTE_FREQ.E5, start: 0, dur: 0.09, vol: 0.15 * volScale });
        tone({ type: 'sine', freq: NOTE_FREQ.B5, start: 0.07, dur: 0.16, vol: 0.16 * volScale });
        break;
      }

      case 'phone_decline': {
        tone({ type: 'sine', freq: NOTE_FREQ.G4, endFreq: NOTE_FREQ.D4, start: 0, dur: 0.11, vol: 0.15 * volScale });
        tone({ type: 'sine', freq: NOTE_FREQ.C4, start: 0.10, dur: 0.16, vol: 0.14 * volScale });
        break;
      }

      case 'text_ping': {
        // Crisp smartphone double-chime notification
        tone({ type: 'sine', freq: NOTE_FREQ.A5, start: 0, dur: 0.11, vol: 0.14 * volScale });
        tone({ type: 'sine', freq: NOTE_FREQ.D6, start: 0.075, dur: 0.19, vol: 0.15 * volScale });
        break;
      }

      case 'chapter': {
        // Dramatic noir chapter title cue
        tone({ type: 'triangle', freq: NOTE_FREQ.D2, start: 0, dur: 1.35, vol: 0.26 * volScale, attack: 0.02, filterType: 'lowpass', filterFreq: 320 });
        [NOTE_FREQ.D3, NOTE_FREQ.F3, NOTE_FREQ.A3, NOTE_FREQ.E4].forEach((f, i) => {
          tone({ type: 'sawtooth', freq: f, start: 0.05 + i * 0.03, dur: 1.35, vol: 0.08 * volScale, attack: 0.08, filterType: 'lowpass', filterFreq: 1100 });
        });
        noiseBurst({ start: 0.04, dur: 0.9, vol: 0.07 * volScale, attack: 0.04, filterType: 'highpass', filterFreq: 5500 });
        break;
      }

      case 'achievement': {
        // Joyful retro-noir fanfare arpeggio
        const fanfare = [NOTE_FREQ.D5, NOTE_FREQ.Fs5, NOTE_FREQ.A5, NOTE_FREQ.D6, NOTE_FREQ.Fs6];
        fanfare.forEach((f, i) => {
          tone({
            type: 'triangle',
            freq: f,
            start: i * 0.075,
            dur: i === fanfare.length - 1 ? 0.55 : 0.22,
            vol: 0.15 * volScale,
          });
        });
        tone({ type: 'sine', freq: NOTE_FREQ.D4, start: 0.3, dur: 0.55, vol: 0.12 * volScale });
        break;
      }

      case 'fridge': {
        // Funny suction-seal pop + low compressor hum
        tone({ type: 'sine', freq: 140, endFreq: 380, start: 0, dur: 0.065, vol: 0.20 * volScale, attack: 0.004 });
        noiseBurst({ start: 0.01, dur: 0.055, vol: 0.11 * volScale, filterType: 'bandpass', filterFreq: 900, endFilterFreq: 1800 });
        tone({ type: 'sawtooth', freq: 60, start: 0.06, dur: 0.52, vol: 0.09 * volScale, attack: 0.05, filterType: 'lowpass', filterFreq: 210 });
        tone({ type: 'sine', freq: 120, start: 0.06, dur: 0.52, vol: 0.06 * volScale, attack: 0.05 });
        break;
      }

      case 'splash': {
        // Bathtub splash! Filtered noise burst + resonant water bloop bubbles
        noiseBurst({ start: 0, dur: 0.34, vol: 0.22 * volScale, attack: 0.01, filterType: 'bandpass', filterFreq: 1600, endFilterFreq: 480, filterQ: 0.85 });
        noiseBurst({ start: 0.03, dur: 0.24, vol: 0.14 * volScale, attack: 0.01, filterType: 'highpass', filterFreq: 2100 });
        // Bubbly water bloop drops
        const bubbles = [
          { t: 0.04, f0: 320, f1: 720 },
          { t: 0.11, f0: 410, f1: 890 },
          { t: 0.19, f0: 280, f1: 640 },
        ];
        bubbles.forEach((b) => {
          tone({ type: 'sine', freq: b.f0, endFreq: b.f1, start: b.t, dur: 0.075, vol: 0.11 * volScale, attack: 0.006 });
        });
        break;
      }

      case 'floppa_purr': {
        // Deep caracal rumble/purr (AM-modulated low sawtooth) + cheeky caracal hiss!
        try {
          const t0 = ctx.currentTime;
          const dur = 0.62;
          const osc = ctx.createOscillator();
          const lfo = ctx.createOscillator();
          const lfoGain = ctx.createGain();
          const filter = ctx.createBiquadFilter();
          const gain = ctx.createGain();

          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(54, t0);
          osc.frequency.linearRampToValueAtTime(46, t0 + dur);

          lfo.type = 'sine';
          lfo.frequency.setValueAtTime(25, t0); // classic feline purr modulation
          lfoGain.gain.value = 0.11 * volScale;

          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(240, t0);
          filter.Q.value = 2.4;

          gain.gain.setValueAtTime(0.0001, t0);
          gain.gain.linearRampToValueAtTime(0.20 * volScale, t0 + 0.07);
          gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

          lfo.connect(lfoGain);
          lfoGain.connect(gain.gain);
          osc.connect(filter);
          filter.connect(gain);
          gain.connect(sfxBus);

          osc.start(t0);
          lfo.start(t0);
          osc.stop(t0 + dur + 0.04);
          lfo.stop(t0 + dur + 0.04);

          // Cheeky short caracal hiss accent at the tail
          noiseBurst({
            start: 0.34,
            dur: 0.22,
            vol: 0.11 * volScale,
            attack: 0.025,
            filterType: 'bandpass',
            filterFreq: 3800,
            endFilterFreq: 2600,
            filterQ: 2.2,
          });
        } catch {}
        break;
      }

      case 'voice': {
        playVoiceBlip(opts);
        break;
      }

      default: {
        // Gentle fallback blip for any unexpected SFX name
        tone({ type: 'sine', freq: 440, dur: 0.06, vol: 0.08 * volScale });
        break;
      }
    }
  }

  // ---------- Public API ----------

  function unlock() {
    if (disposed) return false;
    const c = ensureContext();
    if (!c) return false;
    try {
      const onRunning = () => {
        if (disposed) return;
        applyGains(true);
        if (currentMode !== 'off' && schedulerTimer === null) {
          startMusicScheduler();
        }
        if (ringtoneActive && ringtoneTimer === null) {
          startRingtoneLoop();
        }
      };

      if (c.state === 'suspended' && typeof c.resume === 'function') {
        const p = c.resume();
        if (p && typeof p.then === 'function') {
          p.then(onRunning).catch(() => {});
        }
      } else if (c.state === 'running') {
        onRunning();
      }
      return true;
    } catch {
      return false;
    }
  }

  function setMasterVolume(v) {
    masterVolume = clamp01(v, masterVolume);
    applyGains(false);
  }

  function setMusicVolume(v) {
    musicVolume = clamp01(v, musicVolume);
    applyGains(false);
  }

  function setMuted(b) {
    muted = Boolean(b);
    applyGains(false);
  }

  function setMusicMode(mode) {
    if (disposed) return;
    const normalized = mode ? String(mode).toLowerCase() : 'off';
    const valid = ['menu', 'office', 'apt', 'bingus', 'lab', 'underground', 'finale', 'off'];
    const nextMode = valid.includes(normalized) ? normalized : 'off';

    if (nextMode === currentMode) {
      // Ensure scheduler is running if context became ready since last call
      if (nextMode !== 'off' && isReady() && schedulerTimer === null) {
        startMusicScheduler();
      }
      return;
    }

    currentMode = nextMode;
    stepIndex = 0;

    if (nextMode === 'off') {
      stopMusicScheduler();
      stopRainVinyl();
      return;
    }

    if (isReady()) {
      startMusicScheduler();
    }
  }

  function playRingtone(on) {
    if (disposed) return;
    const next = Boolean(on);
    if (next === ringtoneActive) {
      if (next && isReady() && ringtoneTimer === null) {
        startRingtoneLoop();
      }
      return;
    }
    ringtoneActive = next;
    if (next) {
      if (isReady()) {
        startRingtoneLoop();
      }
    } else {
      stopRingtoneLoop(true);
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    currentMode = 'off';
    ringtoneActive = false;
    stopMusicScheduler();
    stopRingtoneLoop(false);
    stopRainVinyl();
    if (ctx) {
      try {
        if (typeof ctx.close === 'function') {
          const p = ctx.close();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
      } catch {}
      ctx = null;
    }
    compressor = null;
    masterGain = null;
    musicDuckGain = null;
    musicBus = null;
    sfxBus = null;
    ringtoneBus = null;
    whiteNoiseBuf = null;
    rainVinylBuf = null;
  }

  return {
    unlock,
    setMasterVolume,
    setMusicVolume,
    setMuted,
    setMusicMode,
    playRingtone,
    sfx: playSfx,
    dispose,
  };
}

export default createAudio;
