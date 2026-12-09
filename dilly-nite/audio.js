// DILLY NITE — Pure Web Audio API procedural sound engine (never throws in headless/blocked environments).

const MAX_VOICES = 48;

const state = {
  ctx: null,
  master: null,
  sfx: null,
  music: null,
  noiseBuf: null,
  brownBuf: null,
  wind: null,
  vol: { master: 0.78, sfx: 0.88, music: 0.5 },
  voices: 0,
  weakStreak: 0,
  weakLastT: -10,
  lastChestHumT: -10,
  emoteStop: null
};

function getCtx() {
  if (!state.ctx) return null;
  if (state.ctx.state === "closed") return null;
  if (state.ctx.state === "suspended") {
    try { state.ctx.resume().catch(() => {}); } catch (_) { /* ignore */ }
  }
  return state.ctx;
}

function canSpawnVoice() {
  return !!state.ctx && state.ctx.state !== "closed" && state.voices < MAX_VOICES;
}

function trackNode(node, stopTime) {
  state.voices++;
  node.onended = () => {
    state.voices = Math.max(0, state.voices - 1);
  };
  try {
    node.stop(stopTime);
  } catch (_) {
    state.voices = Math.max(0, state.voices - 1);
  }
}

function applyGainRamp(gainParam, startT, attack, peak, dur) {
  const safePeak = Math.max(peak, 0.0002);
  const safeDur = Math.max(dur, attack + 0.005);
  gainParam.setValueAtTime(0.0001, startT);
  gainParam.exponentialRampToValueAtTime(safePeak, startT + Math.max(0.001, attack));
  gainParam.exponentialRampToValueAtTime(0.0001, startT + safeDur);
}

function playTone(startT, freq, dur, type, vol, dest, endFreq = null, attack = 0.004) {
  if (!canSpawnVoice()) return null;
  try {
    const ctx = state.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(Math.max(20, freq), startT);
    if (endFreq != null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startT + Math.max(0.005, dur));
    }
    applyGainRamp(g.gain, startT, attack, vol, dur);
    osc.connect(g);
    g.connect(dest || state.sfx);
    osc.start(startT);
    trackNode(osc, startT + dur + 0.04);
    return osc;
  } catch (_) {
    return null;
  }
}

function playNoise(startT, dur, vol, filterType, freq, dest, q = 0.8, attack = 0.003, endFreq = null, brown = false) {
  if (!canSpawnVoice()) return null;
  const buf = brown ? state.brownBuf : state.noiseBuf;
  if (!buf) return null;
  try {
    const ctx = state.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const offset = Math.random() * Math.max(0.01, buf.duration - Math.min(dur, buf.duration * 0.5));
    const flt = ctx.createBiquadFilter();
    flt.type = filterType || "bandpass";
    flt.frequency.setValueAtTime(Math.max(40, freq), startT);
    if (endFreq != null) {
      flt.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), startT + Math.max(0.005, dur));
    }
    flt.Q.value = q;
    const g = ctx.createGain();
    applyGainRamp(g.gain, startT, attack, vol, dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(dest || state.sfx);
    src.start(startT, offset);
    trackNode(src, startT + dur + 0.04);
    return src;
  } catch (_) {
    return null;
  }
}

function syncGains() {
  const ctx = state.ctx;
  if (!ctx || !state.master) return;
  try {
    const t = ctx.currentTime;
    state.master.gain.setTargetAtTime(state.vol.master, t, 0.03);
    state.sfx.gain.setTargetAtTime(state.vol.sfx, t, 0.03);
    state.music.gain.setTargetAtTime(state.vol.music, t, 0.03);
  } catch (_) { /* ignore */ }
}

export function initAudio() {
  try {
    if (state.ctx) {
      if (state.ctx.state === "suspended") {
        state.ctx.resume().catch(() => {});
      }
      return true;
    }
    if (typeof window === "undefined") return false;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;

    const ctx = new AC();
    state.ctx = ctx;

    const master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.knee.value = 18;
    comp.ratio.value = 4;
    comp.attack.value = 0.003;
    comp.release.value = 0.16;

    const sfx = ctx.createGain();
    const music = ctx.createGain();

    sfx.connect(comp);
    music.connect(comp);
    comp.connect(master);
    master.connect(ctx.destination);

    state.master = master;
    state.sfx = sfx;
    state.music = music;

    // White noise buffer (2s)
    const sr = ctx.sampleRate || 44100;
    const white = ctx.createBuffer(1, sr * 2, sr);
    const wd = white.getChannelData(0);
    for (let i = 0; i < wd.length; i++) wd[i] = Math.random() * 2 - 1;
    state.noiseBuf = white;

    // Brown noise buffer (3s) for skydiving wind & explosions
    const brown = ctx.createBuffer(1, sr * 3, sr);
    const bd = brown.getChannelData(0);
    let acc = 0;
    for (let i = 0; i < bd.length; i++) {
      acc = (acc + 0.025 * (Math.random() * 2 - 1)) / 1.025;
      bd[i] = Math.max(-1, Math.min(1, acc * 3.4));
    }
    state.brownBuf = brown;

    // Continuous skydiving / gliding wind loop
    const wSrc = ctx.createBufferSource();
    wSrc.buffer = brown;
    wSrc.loop = true;
    const wFlt = ctx.createBiquadFilter();
    wFlt.type = "bandpass";
    wFlt.frequency.value = 420;
    wFlt.Q.value = 0.65;
    const wGain = ctx.createGain();
    wGain.gain.value = 0;
    wSrc.connect(wFlt);
    wFlt.connect(wGain);
    wGain.connect(sfx);
    wSrc.start();
    state.wind = { src: wSrc, flt: wFlt, gain: wGain };

    syncGains();
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return true;
  } catch (_) {
    return false;
  }
}

export function setVolumes(master, sfx, music) {
  if (typeof master === "number" && Number.isFinite(master)) {
    state.vol.master = Math.max(0, Math.min(1, master));
  }
  if (typeof sfx === "number" && Number.isFinite(sfx)) {
    state.vol.sfx = Math.max(0, Math.min(1, sfx));
  }
  if (typeof music === "number" && Number.isFinite(music)) {
    state.vol.music = Math.max(0, Math.min(1, music));
  }
  syncGains();
}

export function sfxBusHorn() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1150;
    lp.connect(state.sfx);

    // Cheerful double Brine Blimp airhorn blast ("HONK-HONK!")
    const blasts = [
      { off: 0.0, dur: 0.24 },
      { off: 0.30, dur: 0.56 }
    ];
    for (const b of blasts) {
      const bt = t + b.off;
      playTone(bt, 233.08, b.dur, "sawtooth", 0.14, lp, 230, 0.015); // Bb3
      playTone(bt, 293.66, b.dur, "sawtooth", 0.12, lp, 291, 0.015); // D4
      playTone(bt, 349.23, b.dur, "sawtooth", 0.10, lp, 347, 0.015); // F4
      playTone(bt, 116.54, b.dur, "triangle", 0.18, lp, 115, 0.015); // Bb2 sub
    }
    setTimeout(() => { try { lp.disconnect(); } catch (_) {} }, 1500);
  } catch (_) { /* ignore */ }
}

export function sfxBusJump() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    playNoise(t, 0.42, 0.35, "bandpass", 1200, state.sfx, 0.7, 0.015, 360);
    playTone(t, 520, 0.14, "triangle", 0.16, state.sfx, 880, 0.008);
    playTone(t + 0.07, 780, 0.22, "sine", 0.14, state.sfx, 1180, 0.008);
  } catch (_) { /* ignore */ }
}

export function sfxGlider(open = true) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    if (open) {
      // Crisp canopy pop + billowing fabric whoosh
      playNoise(t, 0.36, 0.48, "bandpass", 650, state.sfx, 0.75, 0.012, 1650);
      playNoise(t + 0.04, 0.28, 0.32, "lowpass", 420, state.sfx, 0.8, 0.01, 180, true);
      playTone(t, 190, 0.16, "triangle", 0.2, state.sfx, 420, 0.008);
      playTone(t + 0.08, 660, 0.12, "sine", 0.09, state.sfx, 880, 0.006);
    } else {
      // Quick tuck / fold
      playNoise(t, 0.18, 0.3, "bandpass", 1400, state.sfx, 0.9, 0.006, 480);
      playTone(t, 440, 0.11, "triangle", 0.12, state.sfx, 210, 0.005);
    }
  } catch (_) { /* ignore */ }
}

export function sfxSwing() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    playNoise(t, 0.14, 0.28, "bandpass", 1700, state.sfx, 0.95, 0.018, 420);
    playTone(t, 360, 0.1, "sine", 0.07, state.sfx, 160, 0.01);
  } catch (_) { /* ignore */ }
}

const WEAK_SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

// combo = consecutive hits on the same object (main counts them): each one climbs in pitch, so a harvesting
// rhythm feels like it's building up; weak-point crits add the bright chime ladder on top
export function sfxHarvest(mat = "wood", weakPoint = false, combo = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    const pm = 1 + Math.min(10, Math.max(0, combo | 0)) * 0.045; // pitch multiplier
    if (mat === "metal") {
      playTone(t, (680 + Math.random() * 60) * pm, 0.15, "triangle", 0.2, state.sfx, 510 * pm);
      playTone(t, (1120 + Math.random() * 90) * pm, 0.12, "sine", 0.12, state.sfx, 980 * pm);
      playNoise(t, 0.09, 0.3, "highpass", 2600, state.sfx, 1.3);
    } else if (mat === "brick" || mat === "stone") {
      playNoise(t, 0.12, 0.36, "bandpass", 1250 * pm, state.sfx, 1.1, 0.003, 620);
      playTone(t, (310 + Math.random() * 40) * pm, 0.08, "triangle", 0.22, state.sfx, 145 * pm);
      playNoise(t + 0.02, 0.07, 0.22, "highpass", 3200, state.sfx, 0.9);
    } else {
      // Wood thwack
      playTone(t, (210 + Math.random() * 25) * pm, 0.1, "triangle", 0.28, state.sfx, 95 * pm);
      playNoise(t, 0.1, 0.34, "bandpass", 820 * pm, state.sfx, 1.3, 0.002, 420);
    }
    // low body thump so every hit lands with weight
    playTone(t, 92 * Math.sqrt(pm), 0.07, "sine", 0.22, state.sfx, 55, 0.002);

    if (weakPoint) {
      if (t - state.weakLastT < 2.2) {
        state.weakStreak = Math.min(WEAK_SCALE.length - 1, state.weakStreak + 1);
      } else {
        state.weakStreak = 0;
      }
      state.weakLastT = t;
      const base = WEAK_SCALE[state.weakStreak];
      playTone(t, base, 0.18, "sine", 0.22, state.sfx, base * 1.01, 0.003);
      playTone(t + 0.015, base * 1.5, 0.16, "triangle", 0.13, state.sfx, base * 1.52, 0.003);
      playTone(t + 0.03, base * 2.0, 0.12, "sine", 0.08, state.sfx, null, 0.003);
    }
  } catch (_) { /* ignore */ }
}

export function sfxBuildPlace(mat = "wood", mine = true, dist = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    if (!mine) {
      // someone else building: a short distant clack only (no blueprint chirp spam)
      const at = 1 / (1 + Math.max(0, dist) / 14);
      playNoise(t, 0.07, 0.26 * at, "bandpass", mat === "metal" ? 2200 : mat === "brick" ? 1100 : 900, state.sfx, 1.4);
      playTone(t, mat === "metal" ? 480 : 230, 0.07, "triangle", 0.16 * at, state.sfx, 120);
      return;
    }
    // Blueprint snap (random pitch so turbo building doesn't machine-gun one sample) + material thunk
    const pv = 0.94 + Math.random() * 0.12;
    playTone(t, 740 * pv, 0.055, "sine", 0.09, state.sfx, 1080 * pv, 0.002);
    playTone(t, 120 * pv, 0.09, "sine", 0.2, state.sfx, 70, 0.002);
    if (mat === "metal") {
      playNoise(t + 0.01, 0.1, 0.32, "bandpass", 2400, state.sfx, 1.8);
      playTone(t + 0.01, 520, 0.13, "triangle", 0.22, state.sfx, 390);
      playTone(t + 0.02, 920, 0.1, "sine", 0.1, state.sfx, 860);
    } else if (mat === "brick") {
      playNoise(t + 0.01, 0.11, 0.36, "bandpass", 1100, state.sfx, 1.0);
      playTone(t + 0.01, 180, 0.1, "triangle", 0.28, state.sfx, 85);
      playNoise(t + 0.05, 0.07, 0.2, "highpass", 2200, state.sfx, 1.0);
    } else {
      // Wood plank clack-snap
      playNoise(t + 0.01, 0.085, 0.34, "bandpass", 920, state.sfx, 1.5);
      playTone(t + 0.01, 260, 0.08, "triangle", 0.26, state.sfx, 130);
      playTone(t + 0.055, 340, 0.06, "triangle", 0.15, state.sfx, 190);
    }
  } catch (_) { /* ignore */ }
}

export function sfxBuildEdit() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    playTone(t, 880, 0.07, "sine", 0.15, state.sfx, 1180, 0.003);
    playTone(t + 0.045, 1320, 0.11, "triangle", 0.14, state.sfx, 1560, 0.003);
    playNoise(t + 0.02, 0.06, 0.16, "highpass", 3600, state.sfx, 1.2);
  } catch (_) { /* ignore */ }
}

export function sfxChestHum() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    if (t - state.lastChestHumT < 0.85) return;
    state.lastChestHumT = t;
    // Ethereal golden chest choir shimmer
    const chord = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < chord.length; i++) {
      playTone(t + i * 0.02, chord[i], 0.85, "sine", 0.042, state.sfx, chord[i] * 1.005, 0.18);
    }
  } catch (_) { /* ignore */ }
}

export function sfxChestOpen() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    // Latch pop + wooden lid creak + sparkling loot cascade
    playTone(t, 240, 0.09, "triangle", 0.22, state.sfx, 140);
    playNoise(t, 0.08, 0.25, "bandpass", 1400, state.sfx, 1.4);
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    for (let i = 0; i < notes.length; i++) {
      playTone(t + 0.05 + i * 0.055, notes[i], 0.26, "triangle", 0.14, state.sfx, notes[i] * 1.01, 0.008);
      playTone(t + 0.06 + i * 0.055, notes[i] * 2, 0.18, "sine", 0.06, state.sfx, null, 0.008);
    }
  } catch (_) { /* ignore */ }
}

export function sfxShot(weaponId = "ar", dist = 0, mine = false) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const d = mine ? 0 : Math.max(0, Number(dist) || 0);
    if (d > 420) return;
    const atten = 1 / (1 + d / 36);
    const t = ctx.currentTime;
    const w = String(weaponId || "ar").toLowerCase();
    if (mine) {
      // your own gun: a short low "thump" under the crack for weight, plus a mechanical click tail
      playTone(t, w === "pump" || w === "bolt" ? 70 : 95, w === "pump" || w === "bolt" ? 0.18 : 0.07, "sine", w === "smg" || w === "pistol" ? 0.18 : 0.32, state.sfx, 40, 0.001);
      playNoise(t + 0.03, 0.03, 0.08, "bandpass", 3800, state.sfx, 3);
    }

    if (w === "pump") {
      // Heavy booming Pump Shotgun + rack click
      playNoise(t, 0.24, 0.72 * atten, "lowpass", 1100, state.sfx, 0.7, 0.002, 260);
      playNoise(t, 0.11, 0.55 * atten, "highpass", 1800, state.sfx, 0.6);
      playTone(t, 125, 0.22, "sine", 0.68 * atten, state.sfx, 38);
      if (d < 20) {
        playNoise(t + 0.28, 0.05, 0.2 * atten, "bandpass", 2200, state.sfx, 2.5);
        playNoise(t + 0.36, 0.05, 0.22 * atten, "bandpass", 2800, state.sfx, 2.5);
      }
    } else if (w === "tac") {
      // Snappy Tactical Shotgun
      playNoise(t, 0.18, 0.62 * atten, "lowpass", 1350, state.sfx, 0.8, 0.002, 340);
      playNoise(t, 0.08, 0.45 * atten, "highpass", 2000, state.sfx, 0.6);
      playTone(t, 150, 0.16, "sine", 0.55 * atten, state.sfx, 48);
    } else if (w === "smg") {
      // Rapid crisp SMG pop
      playNoise(t, 0.055, 0.42 * atten, "highpass", 2400, state.sfx, 0.8);
      playNoise(t, 0.07, 0.35 * atten, "bandpass", 1300, state.sfx, 1.2);
      playTone(t, 220, 0.06, "triangle", 0.32 * atten, state.sfx, 95);
    } else if (w === "pistol") {
      // Suppressed Pistol thwip
      playNoise(t, 0.048, 0.24 * atten, "highpass", 3400, state.sfx, 1.0);
      playTone(t, 280, 0.05, "sine", 0.2 * atten, state.sfx, 120);
    } else if (w === "bolt") {
      // Thunderous Bolt-Action Sniper crack
      playNoise(t, 0.18, 0.82 * atten, "highpass", 2600, state.sfx, 0.6);
      playNoise(t, 0.34, 0.68 * atten, "lowpass", 900, state.sfx, 0.6, 0.002, 220);
      playTone(t, 110, 0.32, "sine", 0.72 * atten, state.sfx, 32);
      playTone(t + 0.01, 460, 0.14, "sawtooth", 0.18 * atten, state.sfx, 90);
    } else if (w === "rpg") {
      // Rocket Launcher tube thoomp + ignition whoosh
      playTone(t, 180, 0.22, "sine", 0.58 * atten, state.sfx, 55, 0.004);
      playNoise(t, 0.16, 0.44 * atten, "bandpass", 520, state.sfx, 1.4, 0.004, 240);
      playNoise(t + 0.04, 0.55, 0.42 * atten, "bandpass", 1400, state.sfx, 0.7, 0.03, 520);
    } else if (w === "burst") {
      // Tight Burst AR bark
      playNoise(t, 0.08, 0.5 * atten, "highpass", 2100, state.sfx, 0.7);
      playNoise(t, 0.11, 0.42 * atten, "bandpass", 1150, state.sfx, 1.1);
      playTone(t, 175, 0.09, "sine", 0.45 * atten, state.sfx, 68);
    } else {
      // Assault rifle punch
      playNoise(t, 0.095, 0.54 * atten, "highpass", 1950, state.sfx, 0.65);
      playNoise(t, 0.13, 0.46 * atten, "bandpass", 980, state.sfx, 1.0);
      playTone(t, 155, 0.11, "sine", 0.52 * atten, state.sfx, 58);
    }
  } catch (_) { /* ignore */ }
}

export function sfxRocketBoom(dist = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const d = Math.max(0, Number(dist) || 0);
    const atten = 1 / (1 + d / 55);
    const t = ctx.currentTime;
    playTone(t, 115, 0.68, "sine", 0.85 * atten, state.sfx, 24, 0.003);
    playNoise(t, 0.88, 0.88 * atten, "lowpass", 680, state.sfx, 0.55, 0.004, 140, true);
    playNoise(t, 0.22, 0.62 * atten, "highpass", 1700, state.sfx, 0.65, 0.002);
    playNoise(t + 0.08, 0.55, 0.36 * atten, "bandpass", 1100, state.sfx, 0.9, 0.02, 320);
  } catch (_) { /* ignore */ }
}

export function sfxHit(shield = false, head = false) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    if (head) {
      // Bright golden headshot dink!
      playTone(t, 2150, 0.09, "triangle", 0.24, state.sfx, 2600, 0.002);
      playTone(t + 0.018, 3150, 0.12, "sine", 0.2, state.sfx, 2800, 0.002);
      playNoise(t, 0.04, 0.22, "highpass", 3400, state.sfx, 1.2);
    } else if (shield) {
      // Blue shield crystalline ping
      playTone(t, 1380, 0.075, "sine", 0.2, state.sfx, 1680, 0.002);
      playTone(t + 0.012, 2060, 0.08, "triangle", 0.13, state.sfx, 1850, 0.002);
    } else {
      // Crisp body hitmarker tick
      playTone(t, 960, 0.045, "triangle", 0.18, state.sfx, 640, 0.002);
      playNoise(t, 0.03, 0.14, "bandpass", 1900, state.sfx, 1.5);
    }
  } catch (_) { /* ignore */ }
}

export function sfxShieldBreak() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    // Glass-shatter + electric zap
    playNoise(t, 0.28, 0.58, "highpass", 2800, state.sfx, 0.85, 0.002);
    playNoise(t + 0.03, 0.24, 0.38, "bandpass", 4200, state.sfx, 1.4, 0.003, 1800);
    const shards = [2850, 2240, 1760, 1280, 920];
    for (let i = 0; i < shards.length; i++) {
      playTone(t + i * 0.028, shards[i], 0.14, "triangle", 0.16, state.sfx, shards[i] * 0.72, 0.002);
    }
    playTone(t, 260, 0.18, "sawtooth", 0.14, state.sfx, 95, 0.003);
  } catch (_) { /* ignore */ }
}

export function sfxElim() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    // Punchy elimination boom + digital digitize-out sweep + reward chime
    playTone(t, 160, 0.22, "sine", 0.34, state.sfx, 55, 0.004);
    playNoise(t + 0.02, 0.26, 0.26, "bandpass", 2400, state.sfx, 1.5, 0.008, 620);
    playTone(t + 0.03, 587.33, 0.14, "triangle", 0.18, state.sfx, 620, 0.004);
    playTone(t + 0.11, 880.0, 0.24, "triangle", 0.2, state.sfx, 910, 0.004);
    playTone(t + 0.18, 1174.66, 0.28, "sine", 0.15, state.sfx, null, 0.005);
  } catch (_) { /* ignore */ }
}

export function sfxDrinkDone() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    // Refreshing gulp + glowing shield/heal restore chime
    playTone(t, 320, 0.08, "sine", 0.18, state.sfx, 540, 0.005);
    playTone(t + 0.08, 523.25, 0.16, "sine", 0.16, state.sfx, 535, 0.006);
    playTone(t + 0.14, 659.25, 0.18, "triangle", 0.16, state.sfx, 670, 0.006);
    playTone(t + 0.21, 1046.5, 0.3, "sine", 0.18, state.sfx, 1060, 0.008);
  } catch (_) { /* ignore */ }
}

export function sfxLaunchPad() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    // Energetic springy BOING-WHOOSH upward launch!
    playTone(t, 160, 0.42, "sawtooth", 0.18, state.sfx, 1180, 0.008);
    playTone(t, 240, 0.48, "sine", 0.32, state.sfx, 1480, 0.006);
    playNoise(t + 0.02, 0.55, 0.46, "bandpass", 600, state.sfx, 0.7, 0.015, 2800);
    playTone(t + 0.08, 660, 0.25, "triangle", 0.14, state.sfx, 1320, 0.005);
  } catch (_) { /* ignore */ }
}

export function sfxEmote(id = "default_dance") {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    const dest = state.music || state.sfx;

    if (id === "wave") {
      // Friendly cheerful 2-note wave chime
      playTone(t, 587.33, 0.14, "triangle", 0.2, dest, 600, 0.006);
      playTone(t + 0.12, 880.0, 0.26, "triangle", 0.22, dest, 900, 0.006);
      return;
    }

    if (id === "floss") {
      // Bouncy upbeat electronic disco-house groove (16th-note pulse)
      const bass = [130.81, 130.81, 155.56, 174.61, 130.81, 130.81, 196.0, 174.61];
      const lead = [523.25, 622.25, 587.33, 523.25, 698.46, 622.25, 587.33, 783.99];
      const step = 0.22;
      for (let i = 0; i < 16; i++) {
        const nt = t + i * step;
        if (i % 2 === 0) playTone(nt, 85, 0.1, "sine", 0.3, dest, 42, 0.003); // kick
        if (i % 4 === 2) playNoise(nt, 0.07, 0.2, "highpass", 2200, dest, 0.9); // clap
        playTone(nt, bass[i % bass.length], 0.16, "sawtooth", 0.11, dest, null, 0.006);
        if (i % 2 === 1) playTone(nt, lead[i % lead.length], 0.14, "triangle", 0.12, dest, null, 0.005);
      }
      return;
    }

    if (id === "take_l") {
      // Cheeky bouncy carnival oom-pah rhythm
      const melody = [392, 466.16, 523.25, 493.88, 466.16, 392, 440, 392, 523.25, 466.16, 392, 349.23];
      const step = 0.24;
      for (let i = 0; i < melody.length; i++) {
        const nt = t + i * step;
        playTone(nt, i % 2 === 0 ? 130.81 : 196.0, 0.14, "triangle", 0.2, dest, null, 0.005);
        playTone(nt, melody[i], 0.18, "square", 0.09, dest, melody[i] * 1.01, 0.008);
        if (i % 2 === 1) playNoise(nt, 0.05, 0.14, "bandpass", 1800, dest, 1.4);
      }
      return;
    }

    // default_dance: Upbeat 80s funk-pop clap + slap bass + bright synth riff
    const beat = 0.25;
    // Opening punchy clap-clap-stomp
    playNoise(t + 0.0, 0.08, 0.34, "bandpass", 1700, state.sfx, 1.1);
    playTone(t + 0.0, 120, 0.1, "sine", 0.3, dest, 55);
    playNoise(t + 0.26, 0.08, 0.34, "bandpass", 1800, state.sfx, 1.1);
    playNoise(t + 0.44, 0.09, 0.36, "bandpass", 1600, state.sfx, 1.0);

    const riff = [
      [0.65, 329.63, 0.18], // E4
      [0.90, 392.00, 0.16], // G4
      [1.12, 440.00, 0.24], // A4
      [1.45, 392.00, 0.16], // G4
      [1.68, 329.63, 0.18], // E4
      [1.92, 293.66, 0.22], // D4
      [2.22, 329.63, 0.20], // E4
      [2.52, 440.00, 0.18], // A4
      [2.78, 493.88, 0.18], // B4
      [3.04, 523.25, 0.32], // C5
      [3.45, 493.88, 0.18], // B4
      [3.70, 440.00, 0.26]  // A4
    ];
    for (let i = 0; i < 16; i++) {
      const bt = t + 0.65 + i * beat;
      if (i % 2 === 0) playTone(bt, 98, 0.12, "sine", 0.28, dest, 48, 0.004);
      if (i % 2 === 1) playNoise(bt, 0.06, 0.18, "bandpass", 1900, dest, 1.2);
      playTone(bt, i % 4 < 2 ? 110 : 130.81, 0.15, "sawtooth", 0.08, dest, null, 0.006);
    }
    for (const [off, f, dur] of riff) {
      playTone(t + off, f, dur, "triangle", 0.18, dest, null, 0.006);
      playTone(t + off, f * 2, dur * 0.85, "sine", 0.07, dest, null, 0.006);
    }
  } catch (_) { /* ignore */ }
}

export function sfxVictory() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    const dest = state.music || state.sfx;
    // Triumphant LAST DILL STANDING fanfare!
    const fanfare = [
      { off: 0.00, f: 523.25, d: 0.20 }, // C5
      { off: 0.18, f: 659.25, d: 0.20 }, // E5
      { off: 0.36, f: 783.99, d: 0.22 }, // G5
      { off: 0.60, f: 1046.5, d: 0.85 }, // C6
      { off: 0.60, f: 783.99, d: 0.85 }, // G5
      { off: 0.60, f: 523.25, d: 0.85 }, // C5
      { off: 0.60, f: 261.63, d: 0.90 }  // C4 bass
    ];
    for (const n of fanfare) {
      playTone(t + n.off, n.f, n.d, "sawtooth", 0.11, dest, n.f * 1.002, 0.015);
      playTone(t + n.off, n.f, n.d, "triangle", 0.14, dest, null, 0.01);
    }
    playNoise(t + 0.58, 0.65, 0.22, "highpass", 4200, state.sfx, 0.7, 0.03);
  } catch (_) { /* ignore */ }
}

export function sfxSlide() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    // Crisp gritty turf/gravel slide whoosh
    playNoise(t, 0.34, 0.36, "bandpass", 1100, state.sfx, 0.75, 0.015, 420);
    playNoise(t + 0.02, 0.28, 0.24, "lowpass", 460, state.sfx, 0.7, 0.02, 190, true);
    playTone(t, 195, 0.14, "triangle", 0.14, state.sfx, 95, 0.006);
  } catch (_) { /* ignore */ }
}

export function sfxMantle() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    // Ledge grab thump + quick upward vault scuff
    playTone(t, 150, 0.09, "sine", 0.24, state.sfx, 78, 0.004);
    playNoise(t, 0.08, 0.22, "bandpass", 950, state.sfx, 1.0, 0.005, 1650);
    playTone(t + 0.09, 260, 0.12, "triangle", 0.14, state.sfx, 440, 0.006);
  } catch (_) { /* ignore */ }
}

export function sfxSiphon() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    // Bright ascending crystal shield/siphon shimmer
    playTone(t, 587.33, 0.14, "sine", 0.16, state.sfx, 620, 0.005);
    playTone(t + 0.06, 880.0, 0.18, "triangle", 0.16, state.sfx, 910, 0.005);
    playTone(t + 0.12, 1318.5, 0.28, "sine", 0.18, state.sfx, 1350, 0.006);
  } catch (_) { /* ignore */ }
}

export function updateWind(active = false, speed = 0) {
  const ctx = getCtx();
  if (!ctx || !state.wind) return;
  try {
    const t = ctx.currentTime;
    const sp = Math.max(0, Number(speed) || 0);
    if (active) {
      const norm = Math.min(1, sp / 45);
      const gain = 0.08 + norm * 0.26;
      const freq = 320 + norm * 980;
      state.wind.gain.gain.setTargetAtTime(gain, t, 0.12);
      state.wind.flt.frequency.setTargetAtTime(freq, t, 0.15);
    } else {
      state.wind.gain.gain.setTargetAtTime(0, t, 0.12);
    }
  } catch (_) { /* ignore */ }
}

// ---------------------------------------------------------------------------------------------
// feel cues (movement, reload, UI). All short and cheap; every one is wrapped so audio never throws.
function cue(fn) { const ctx = getCtx(); if (!ctx) return; try { fn(ctx.currentTime); } catch (_) { /* ignore */ } }
const STEP_SURF = {
  grass: { f: 520, q: 0.7, v: 0.07 }, dirt: { f: 700, q: 0.9, v: 0.08 }, sand: { f: 420, q: 0.6, v: 0.07 },
  rock: { f: 1500, q: 1.4, v: 0.08 }, asphalt: { f: 1300, q: 1.2, v: 0.08 }, water: { f: 900, q: 0.5, v: 0.1 },
  hard: { f: 1100, q: 1.6, v: 0.09 }
};
export function sfxStep(surf = "grass", amt = 0.7) {
  cue((t) => {
    const S = STEP_SURF[surf] || STEP_SURF.grass, k = Math.max(0.2, Math.min(1, amt));
    playNoise(t, 0.06, S.v * k, "bandpass", S.f * (0.88 + Math.random() * 0.24), state.sfx, S.q, 0.003);
    playTone(t, 80 + Math.random() * 20, 0.05, "sine", 0.05 * k, state.sfx, 55, 0.002);
    if (surf === "water") playNoise(t + 0.02, 0.12, 0.06 * k, "highpass", 2600, state.sfx, 0.8);
  });
}
export function sfxJump() {
  cue((t) => { playNoise(t, 0.09, 0.09, "bandpass", 1600, state.sfx, 0.8, 0.01, 700); });
}
export function sfxLand(power = 0.5) {
  cue((t) => {
    const k = Math.max(0.1, Math.min(1, power));
    playTone(t, 105, 0.12 + 0.1 * k, "sine", 0.18 + 0.3 * k, state.sfx, 42, 0.002);
    playNoise(t, 0.1 + 0.1 * k, 0.12 + 0.22 * k, "lowpass", 700, state.sfx, 0.7, 0.003, 200, true);
  });
}
const RELOAD_TIME = { ar: 1, burst: 1, smg: 0.9, pistol: 0.8, pump: 1.4, tac: 1.3, bolt: 1.1, rpg: 1.2 };
export function sfxReload(done = false, wid = "ar") {
  cue((t) => {
    if (!done) {
      // mag release + pouch rustle
      playTone(t, 900, 0.04, "square", 0.05, state.sfx, 600, 0.001);
      playNoise(t, 0.05, 0.16, "bandpass", 2400, state.sfx, 2.2);
      playNoise(t + 0.12 * (RELOAD_TIME[wid] || 1), 0.14, 0.07, "bandpass", 1100, state.sfx, 0.8);
    } else {
      // mag seat + bolt rack: the "you're ready" cue
      playNoise(t, 0.04, 0.22, "bandpass", 1900, state.sfx, 2.5);
      playTone(t, 520, 0.05, "square", 0.06, state.sfx, 380, 0.001);
      playNoise(t + 0.08, 0.05, 0.2, "bandpass", 3000, state.sfx, 2.8);
      playTone(t + 0.08, 760, 0.05, "triangle", 0.08, state.sfx, 980, 0.001);
    }
  });
}
export function sfxDry() {
  cue((t) => { playTone(t, 1400, 0.03, "square", 0.06, state.sfx, 1100, 0.001); playNoise(t, 0.025, 0.1, "highpass", 3500, state.sfx, 2); });
}
export function sfxSwap() {
  cue((t) => { playNoise(t, 0.07, 0.12, "bandpass", 1500, state.sfx, 1.2, 0.004, 2600); playTone(t + 0.04, 640, 0.04, "triangle", 0.05, state.sfx, 820, 0.001); });
}
export function sfxDenied() {
  cue((t) => { playTone(t, 220, 0.09, "square", 0.06, state.sfx, 180, 0.002); playTone(t + 0.1, 180, 0.12, "square", 0.06, state.sfx, 150, 0.002); });
}
export function sfxBuildBreak() {
  cue((t) => { playNoise(t, 0.3, 0.4, "lowpass", 1300, state.sfx, 0.7, 0.003, 300, true); playNoise(t + 0.02, 0.18, 0.25, "bandpass", 2300, state.sfx, 1.1); playTone(t, 140, 0.2, "triangle", 0.18, state.sfx, 60); });
}
export function sfxHurt(shield = false) {
  cue((t) => {
    if (shield) { playTone(t, 760, 0.09, "triangle", 0.12, state.sfx, 420, 0.002); playNoise(t, 0.08, 0.14, "highpass", 2800, state.sfx, 1.4); }
    else { playTone(t, 150, 0.12, "sine", 0.3, state.sfx, 70, 0.002); playNoise(t, 0.09, 0.2, "lowpass", 900, state.sfx, 0.7, 0.002, 300, true); }
  });
}
export function sfxStormTick() {
  cue((t) => { playNoise(t, 0.22, 0.2, "bandpass", 700, state.sfx, 1.6, 0.01, 1400); playTone(t, 180, 0.2, "sawtooth", 0.06, state.sfx, 120, 0.01); });
}
