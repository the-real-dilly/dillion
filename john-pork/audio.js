// ============================================================================
// THE HUNT FOR JOHN PORK — Procedural WebAudio Engine
// Dilly Gaming | Zero-dependency ES Module
// Safe in headless / restricted browsers; lazy-initializes on first gesture
// ============================================================================

const MIDI_TO_HZ = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function createAudio() {
  let ctx = null;
  let masterGain = null;
  let musicGain = null;
  let sfxGain = null;
  let ringtoneGain = null;
  let noiseBuffer = null;

  let masterVolume = 0.78;
  let musicVolume = 0.42;
  let muted = false;
  let disposed = false;

  // Ringtone scheduler state
  let ringtoneActive = false;
  let ringtoneTimer = null;
  let ringtoneStep = 0;

  // Music scheduler state
  let musicMode = 'off';
  let musicTimer = null;
  let musicStep = 0;

  // Persistent engine & siren nodes
  let engineNodes = null;
  let sirenNodes = null;

  // --------------------------------------------------------------------------
  // Safe WebAudio Initialization
  // --------------------------------------------------------------------------
  function getAudioContextCtor() {
    try {
      if (typeof window === 'undefined') return null;
      return window.AudioContext || window.webkitAudioContext || null;
    } catch {
      return null;
    }
  }

  function createNoiseBuffer(audioCtx) {
    const length = Math.floor(audioCtx.sampleRate * 1.2);
    const buf = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  function applyGainLevels() {
    if (!ctx || !masterGain || !musicGain || !sfxGain || !ringtoneGain) return;
    try {
      const now = ctx.currentTime;
      const targetMaster = muted ? 0.0001 : clamp(masterVolume, 0, 1);
      // Duck music gently when the phone is ringing
      const duckFactor = ringtoneActive ? 0.25 : 1.0;
      const targetMusic = clamp(musicVolume, 0, 1) * duckFactor;
      masterGain.gain.setTargetAtTime(targetMaster, now, 0.025);
      musicGain.gain.setTargetAtTime(targetMusic, now, 0.06);
      sfxGain.gain.setTargetAtTime(0.95, now, 0.02);
      ringtoneGain.gain.setTargetAtTime(0.85, now, 0.02);
    } catch {
      // Ignore WebAudio scheduling errors in restricted contexts
    }
  }

  function ensureContext() {
    if (disposed) return null;
    if (ctx) {
      if (ctx.state === 'suspended') {
        try {
          const p = ctx.resume();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch {
          // Ignore autoplay block
        }
      }
      return ctx;
    }

    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;

    try {
      ctx = new Ctor();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.14;

      masterGain = ctx.createGain();
      musicGain = ctx.createGain();
      sfxGain = ctx.createGain();
      ringtoneGain = ctx.createGain();

      masterGain.gain.value = muted ? 0.0001 : masterVolume;
      musicGain.gain.value = musicVolume;
      sfxGain.gain.value = 0.95;
      ringtoneGain.gain.value = 0.85;

      musicGain.connect(compressor);
      sfxGain.connect(compressor);
      ringtoneGain.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      noiseBuffer = createNoiseBuffer(ctx);
      applyGainLevels();
      return ctx;
    } catch {
      ctx = null;
      return null;
    }
  }

  // Hook first user gesture to unlock AudioContext cleanly
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    const onFirstGesture = () => {
      ensureContext();
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
      window.removeEventListener('touchstart', onFirstGesture);
    };
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true });
    window.addEventListener('touchstart', onFirstGesture, { passive: true });
  }

  // --------------------------------------------------------------------------
  // Low-level Synth Building Blocks
  // --------------------------------------------------------------------------
  function playTone({
    freq = 440,
    endFreq = null,
    type = 'sine',
    duration = 0.18,
    attack = 0.006,
    gain = 0.2,
    delay = 0,
    detune = 0,
    filterFreq = null,
    filterType = 'lowpass',
    filterQ = 1,
    dest = null,
  }) {
    const c = ensureContext();
    if (!c || muted) return;
    try {
      const start = c.currentTime + delay;
      const stop = start + Math.max(0.02, duration);

      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, freq), start);
      if (endFreq != null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), stop);
      }
      if (detune) osc.detune.setValueAtTime(detune, start);

      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(Math.max(0.0002, gain), start + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, stop);

      const targetDest = dest || sfxGain;
      if (filterFreq) {
        const flt = c.createBiquadFilter();
        flt.type = filterType;
        flt.frequency.setValueAtTime(filterFreq, start);
        flt.Q.setValueAtTime(filterQ, start);
        osc.connect(flt);
        flt.connect(g);
      } else {
        osc.connect(g);
      }
      g.connect(targetDest);

      osc.start(start);
      osc.stop(stop + 0.015);
    } catch {
      // Safe fallback
    }
  }

  function playNoise({
    duration = 0.12,
    attack = 0.003,
    gain = 0.16,
    delay = 0,
    filterType = 'bandpass',
    filterFreq = 1200,
    endFilterFreq = null,
    filterQ = 1.4,
    dest = null,
  }) {
    const c = ensureContext();
    if (!c || !noiseBuffer || muted) return;
    try {
      const start = c.currentTime + delay;
      const stop = start + Math.max(0.02, duration);

      const src = c.createBufferSource();
      src.buffer = noiseBuffer;
      src.loop = true;

      const flt = c.createBiquadFilter();
      flt.type = filterType;
      flt.frequency.setValueAtTime(filterFreq, start);
      if (endFilterFreq != null) {
        flt.frequency.exponentialRampToValueAtTime(Math.max(40, endFilterFreq), stop);
      }
      flt.Q.setValueAtTime(filterQ, start);

      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(Math.max(0.0002, gain), start + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, stop);

      src.connect(flt);
      flt.connect(g);
      g.connect(dest || sfxGain);

      src.start(start, Math.random() * 0.4);
      src.stop(stop + 0.02);
    } catch {
      // Safe fallback
    }
  }

  // Warm marimba/bell voice used for the iconic ringtone and melodic fills
  function playMarimbaNote(midi, { gain = 0.2, duration = 0.24, delay = 0, dest = null, bell = true } = {}) {
    const hz = MIDI_TO_HZ(midi);
    // Woody fundamental
    playTone({
      freq: hz,
      type: 'sine',
      duration,
      attack: 0.004,
      gain,
      delay,
      dest,
    });
    // Mallet 4th harmonic pop (short percussive overtone)
    playTone({
      freq: hz * 4,
      type: 'triangle',
      duration: Math.min(0.065, duration * 0.35),
      attack: 0.002,
      gain: gain * 0.22,
      delay,
      dest,
    });
    // Optional bright phone-bell shimmer (2nd + 3rd harmonic)
    if (bell) {
      playTone({
        freq: hz * 2,
        type: 'sine',
        duration: duration * 0.8,
        attack: 0.003,
        gain: gain * 0.16,
        delay,
        detune: 4,
        dest,
      });
    }
  }

  // --------------------------------------------------------------------------
  // ICONIC "JOHN PORK IS CALLING" MARIMBA / BELL POLYPHONIC RINGTONE
  // --------------------------------------------------------------------------
  // 32-step pattern: 24 steps of super catchy bouncy marimba/bell hook + 8 steps rest
  const RINGTONE_PATTERN = [
    // Bar 1 — bright iconic bouncy arpeggio
    { lead: 72, harm: 76, bass: 48 }, // C5 + E5
    { lead: 76 },                      // E5
    { lead: 79, harm: 84 },            // G5 + C6
    null,
    { lead: 81, harm: 84, bass: 53 },  // A5 + C6
    { lead: 79 },                      // G5
    { lead: 76, harm: 79 },            // E5 + G5
    null,
    // Bar 2 — playful cheeky bounce
    { lead: 74, harm: 77, bass: 55 },  // D5 + F5
    { lead: 76 },                      // E5
    { lead: 79, harm: 83 },            // G5 + B5
    { lead: 81 },                      // A5
    { lead: 84, harm: 88, bass: 48 },  // C6 + E6 (big ring accent!)
    null,
    { lead: 79, harm: 84 },            // G5 + C6
    null,
    // Bar 3 — hilarious syncopated turnaround
    { lead: 81, harm: 84, bass: 53 },  // A5
    { lead: 79 },                      // G5
    { lead: 76, harm: 79 },            // E5
    { lead: 74 },                      // D5
    { lead: 72, harm: 76, bass: 55 },  // C5
    { lead: 79 },                      // G5
    { lead: 84, harm: 88, bass: 48 },  // C6!
    null,
    // Bar 4 — classic phone ring pause before repeating
    null, null, null, null, null, null, null, null,
  ];

  function tickRingtone() {
    if (!ringtoneActive || disposed) return;
    const c = ensureContext();
    if (c && !muted) {
      const ev = RINGTONE_PATTERN[ringtoneStep % RINGTONE_PATTERN.length];
      if (ev) {
        if (ev.lead) {
          playMarimbaNote(ev.lead, { gain: 0.22, duration: 0.24, dest: ringtoneGain, bell: true });
        }
        if (ev.harm) {
          playMarimbaNote(ev.harm, { gain: 0.12, duration: 0.28, delay: 0.008, dest: ringtoneGain, bell: true });
        }
        if (ev.bass) {
          playTone({
            freq: MIDI_TO_HZ(ev.bass),
            type: 'triangle',
            duration: 0.22,
            attack: 0.006,
            gain: 0.16,
            filterFreq: 700,
            dest: ringtoneGain,
          });
        }
      }
    }
    ringtoneStep = (ringtoneStep + 1) % RINGTONE_PATTERN.length;
  }

  function playRingtone(on) {
    const want = Boolean(on);
    if (want === ringtoneActive) return;
    ringtoneActive = want;
    if (ringtoneTimer) {
      clearInterval(ringtoneTimer);
      ringtoneTimer = null;
    }
    applyGainLevels();
    if (ringtoneActive && !disposed) {
      ringtoneStep = 0;
      ensureContext();
      tickRingtone();
      // ~155 BPM eighth-note bounce (105 ms per step)
      ringtoneTimer = setInterval(tickRingtone, 105);
    }
  }

  // --------------------------------------------------------------------------
  // ADAPTIVE PROCEDURAL BACKGROUND MUSIC
  // Modes: 'menu' | 'city' | 'chase' | 'underground' | 'horror' | 'finale' | 'off'
  // --------------------------------------------------------------------------
  const MUSIC_TRACKS = {
    menu: {
      stepMs: 320,
      chords: [
        [50, 53, 57, 60, 64], // Dm9
        [43, 53, 57, 59, 64], // G13
        [48, 52, 55, 59, 62], // Cmaj9
        [45, 52, 55, 61, 64], // A7
      ],
      melody: [69, null, 72, null, 71, null, 67, null, 64, null, 67, 69, 64, null, null, null],
      bass: [38, null, null, 38, 43, null, null, 43, 36, null, null, 36, 45, null, 43, null],
    },
    city: {
      stepMs: 225,
      chords: [
        [48, 55, 59, 64], // Cmaj7
        [45, 52, 55, 60], // Am7
        [41, 53, 57, 60], // Fmaj7
        [43, 53, 55, 59], // G7
      ],
      melody: [72, null, 76, 79, null, 76, 72, null, 69, null, 72, 74, null, 72, 67, null],
      bass: [36, null, 48, 36, 33, null, 45, 33, 41, null, 41, 45, 43, null, 47, 43],
    },
    chase: {
      stepMs: 140,
      chords: [
        [50, 53, 57], // Dm
        [50, 53, 57], // Dm
        [46, 50, 53], // Bb
        [48, 52, 55], // C
      ],
      melody: [62, 65, 69, 65, 74, null, 72, 69, 65, 69, 70, 69, 67, null, 64, 67],
      bass: [38, 38, 50, 38, 38, 38, 50, 38, 34, 34, 46, 34, 36, 36, 48, 36],
    },
    underground: {
      stepMs: 280,
      chords: [
        [45, 52, 57, 60], // Am
        [43, 50, 55, 59], // G
        [41, 48, 53, 57], // F
        [40, 47, 52, 55], // Em
      ],
      melody: [76, null, null, 72, null, 79, null, null, 74, null, 72, null, 69, null, null, null],
      bass: [33, null, null, 33, null, 40, null, null, 31, null, null, 31, 29, null, 28, null],
    },
    horror: {
      stepMs: 420,
      chords: [
        [38, 44, 50], // D tritone drone
        [37, 43, 49], // C# eerie shift
        [38, 44, 50],
        [36, 42, 48],
      ],
      melody: [81, null, null, null, 75, null, null, null, 82, null, null, 76, null, null, null, null],
      bass: [26, null, null, null, null, null, 26, null, 25, null, null, null, null, null, 24, null],
    },
    finale: {
      stepMs: 155,
      chords: [
        [42, 49, 54, 57], // F#m
        [38, 45, 50, 54], // D
        [45, 52, 57, 61], // A
        [40, 47, 52, 56], // E
      ],
      melody: [66, 69, 73, 78, 73, 69, 74, 78, 73, 76, 81, 76, 71, 76, 80, 76],
      bass: [30, 42, 30, 42, 38, 50, 38, 50, 33, 45, 33, 45, 28, 40, 28, 40],
    },
  };

  function tickMusic() {
    if (disposed || musicMode === 'off') return;
    const track = MUSIC_TRACKS[musicMode];
    if (!track) return;
    const c = ensureContext();
    if (!c || muted) {
      musicStep = (musicStep + 1) % 64;
      return;
    }

    const s = musicStep % 16;
    const chordIndex = Math.floor(s / 4) % track.chords.length;
    const chord = track.chords[chordIndex];
    const bassNote = track.bass[s];
    const melNote = track.melody[s];

    // Pad / Chord hits on downbeats
    if (s % 4 === 0) {
      const chordDur = (track.stepMs * 4.2) / 1000;
      const chordGain = musicMode === 'horror' ? 0.055 : 0.048;
      const chordType = musicMode === 'finale' || musicMode === 'chase' ? 'sawtooth' : 'triangle';
      const filterF = musicMode === 'horror' ? 420 : musicMode === 'underground' ? 680 : 1100;
      for (let i = 0; i < chord.length; i++) {
        playTone({
          freq: MIDI_TO_HZ(chord[i]),
          type: chordType,
          duration: chordDur,
          attack: musicMode === 'horror' ? 0.25 : 0.04,
          gain: chordGain / Math.sqrt(chord.length),
          detune: i % 2 === 0 ? -5 : 5,
          filterFreq: filterF,
          dest: musicGain,
        });
      }
    }

    // Bassline
    if (bassNote != null) {
      playTone({
        freq: MIDI_TO_HZ(bassNote),
        type: musicMode === 'chase' || musicMode === 'finale' ? 'sawtooth' : 'triangle',
        duration: (track.stepMs * 1.4) / 1000,
        attack: 0.008,
        gain: musicMode === 'horror' ? 0.14 : 0.13,
        filterFreq: musicMode === 'chase' ? 520 : 380,
        dest: musicGain,
      });
    }

    // Melodic voice tailored to mode
    if (melNote != null) {
      if (musicMode === 'city') {
        playMarimbaNote(melNote, { gain: 0.085, duration: 0.22, dest: musicGain, bell: false });
      } else if (musicMode === 'underground') {
        // Glassy aquatic echo ping
        playTone({
          freq: MIDI_TO_HZ(melNote),
          type: 'sine',
          duration: 0.45,
          attack: 0.008,
          gain: 0.075,
          dest: musicGain,
        });
        playTone({
          freq: MIDI_TO_HZ(melNote),
          type: 'sine',
          duration: 0.35,
          attack: 0.01,
          gain: 0.032,
          delay: 0.24,
          dest: musicGain,
        });
      } else if (musicMode === 'horror') {
        // Spooky high music-box note slightly detuned
        playTone({
          freq: MIDI_TO_HZ(melNote),
          type: 'sine',
          duration: 0.75,
          attack: 0.005,
          gain: 0.055,
          detune: (Math.random() - 0.5) * 28,
          dest: musicGain,
        });
      } else if (musicMode === 'chase' || musicMode === 'finale') {
        playTone({
          freq: MIDI_TO_HZ(melNote),
          type: musicMode === 'finale' ? 'triangle' : 'square',
          duration: (track.stepMs * 1.15) / 1000,
          attack: 0.006,
          gain: musicMode === 'finale' ? 0.08 : 0.055,
          filterFreq: 1900,
          dest: musicGain,
        });
      } else {
        // Menu noir electric piano
        playTone({
          freq: MIDI_TO_HZ(melNote),
          type: 'sine',
          duration: 0.42,
          attack: 0.012,
          gain: 0.07,
          dest: musicGain,
        });
      }
    }

    // Subtle procedural percussion
    if (musicMode === 'city' || musicMode === 'chase' || musicMode === 'finale') {
      // Kick on 0, 4, 8, 12 (or syncopated in city)
      if (s % 4 === 0 || (musicMode === 'chase' && s % 4 === 2)) {
        playTone({
          freq: 125,
          endFreq: 42,
          type: 'sine',
          duration: 0.11,
          attack: 0.003,
          gain: musicMode === 'city' ? 0.11 : 0.15,
          dest: musicGain,
        });
      }
      // Snare / rim on 4 and 12
      if (s === 4 || s === 12) {
        playNoise({
          duration: 0.09,
          gain: musicMode === 'city' ? 0.045 : 0.085,
          filterType: 'highpass',
          filterFreq: 1400,
          dest: musicGain,
        });
      }
      // Soft hi-hat on odd steps
      if (s % 2 === 1) {
        playNoise({
          duration: 0.035,
          gain: musicMode === 'city' ? 0.022 : 0.036,
          filterType: 'highpass',
          filterFreq: 6000,
          dest: musicGain,
        });
      }
    } else if (musicMode === 'horror' && (s === 0 || s === 2)) {
      // Soft eerie heartbeat thump
      playTone({
        freq: 64,
        endFreq: 34,
        type: 'sine',
        duration: 0.18,
        attack: 0.01,
        gain: 0.12,
        dest: musicGain,
      });
    }

    musicStep = (musicStep + 1) % 64;
  }

  function setMusicMode(mode) {
    const next = mode && (mode === 'off' || MUSIC_TRACKS[mode]) ? mode : 'off';
    if (next === musicMode) return;
    musicMode = next;
    if (musicTimer) {
      clearInterval(musicTimer);
      musicTimer = null;
    }
    if (musicMode === 'off' || disposed) return;
    musicStep = 0;
    const track = MUSIC_TRACKS[musicMode];
    tickMusic();
    musicTimer = setInterval(tickMusic, track.stepMs);
  }

  // --------------------------------------------------------------------------
  // SOUND EFFECTS LIBRARY
  // --------------------------------------------------------------------------
  function playVoiceBlip(opts = {}) {
    const who = String(opts.voice || opts.character || 'neutral').toLowerCase();
    const jitter = 0.94 + Math.random() * 0.12;

    if (who.includes('pig') || who.includes('brine')) {
      // Deep nasal oink-grunt
      playTone({
        freq: 145 * jitter,
        endFreq: 195 * jitter,
        type: 'sawtooth',
        duration: 0.095,
        attack: 0.006,
        gain: 0.15,
        filterType: 'bandpass',
        filterFreq: 520,
        filterQ: 3.5,
      });
      playTone({
        freq: 105 * jitter,
        endFreq: 130 * jitter,
        type: 'triangle',
        duration: 0.09,
        gain: 0.11,
      });
      return;
    }

    if (who.includes('cheese') || who.includes('tim')) {
      // Squeaky frantic high-pitched cheese-boy chirp
      playTone({
        freq: 640 * jitter,
        endFreq: 860 * jitter,
        type: 'triangle',
        duration: 0.075,
        attack: 0.004,
        gain: 0.14,
      });
      playTone({
        freq: 920 * jitter,
        endFreq: 740 * jitter,
        type: 'sine',
        duration: 0.055,
        delay: 0.03,
        gain: 0.08,
      });
      return;
    }

    if (who.includes('flopper')) {
      // Bubbly underwater "blub!" resonant pop
      playTone({
        freq: 290 * jitter,
        endFreq: 690 * jitter,
        type: 'sine',
        duration: 0.09,
        attack: 0.005,
        gain: 0.18,
      });
      playTone({
        freq: 460 * jitter,
        endFreq: 980 * jitter,
        type: 'sine',
        duration: 0.06,
        delay: 0.045,
        gain: 0.11,
      });
      return;
    }

    if (who.includes('john')) {
      // Smooth charismatic phone-filtered baritone oink
      playTone({
        freq: 215 * jitter,
        endFreq: 265 * jitter,
        type: 'sawtooth',
        duration: 0.09,
        attack: 0.005,
        gain: 0.14,
        filterType: 'bandpass',
        filterFreq: 950,
        filterQ: 2.2,
      });
      return;
    }

    if (who.includes('ham') || who.includes('deep') || who.includes('guard')) {
      // Low noir/bouncer voice
      playTone({
        freq: 125 * jitter,
        endFreq: 112 * jitter,
        type: 'sawtooth',
        duration: 0.085,
        gain: 0.13,
        filterFreq: 480,
      });
      return;
    }

    if (who.includes('reporter') || who.includes('brenda')) {
      // Brisk bright news-anchor tone
      playTone({
        freq: 460 * jitter,
        endFreq: 510 * jitter,
        type: 'triangle',
        duration: 0.065,
        gain: 0.12,
      });
      return;
    }

    if (who.includes('dan')) {
      // Warbly tinny conspiracy blip
      playTone({
        freq: 380 * jitter,
        endFreq: 520 * jitter,
        type: 'square',
        duration: 0.07,
        gain: 0.075,
        filterType: 'bandpass',
        filterFreq: 1600,
        filterQ: 4,
      });
      return;
    }

    if (who.includes('dilly')) {
      // Playful crunchy pickle pop
      playTone({
        freq: 360 * jitter,
        endFreq: 560 * jitter,
        type: 'sine',
        duration: 0.07,
        gain: 0.15,
      });
      return;
    }

    // Friendly default civilian / protester blip
    const base = who.includes('protest') ? 410 : 320;
    playTone({
      freq: base * jitter,
      endFreq: (base + 45) * jitter,
      type: 'triangle',
      duration: 0.065,
      gain: 0.11,
    });
  }

  function sfx(name, opts = {}) {
    if (disposed || muted) return;
    if (!ensureContext()) return;

    switch (name) {
      case 'click':
        playTone({ freq: 780, endFreq: 520, type: 'triangle', duration: 0.045, attack: 0.002, gain: 0.13 });
        break;

      case 'call_accept':
        playTone({ freq: MIDI_TO_HZ(72), type: 'sine', duration: 0.12, gain: 0.2 });
        playTone({ freq: MIDI_TO_HZ(79), type: 'sine', duration: 0.22, delay: 0.08, gain: 0.22 });
        playTone({ freq: MIDI_TO_HZ(84), type: 'triangle', duration: 0.25, delay: 0.15, gain: 0.14 });
        break;

      case 'call_decline':
        playTone({ freq: 420, endFreq: 310, type: 'sawtooth', duration: 0.14, gain: 0.12, filterFreq: 900 });
        playTone({ freq: 290, endFreq: 180, type: 'sawtooth', duration: 0.22, delay: 0.13, gain: 0.14, filterFreq: 750 });
        break;

      case 'text_ping':
        playMarimbaNote(81, { gain: 0.16, duration: 0.14, bell: true });
        playMarimbaNote(88, { gain: 0.18, duration: 0.2, delay: 0.085, bell: true });
        break;

      case 'clue':
        // Sparkling mystery reveal arpeggio
        [69, 73, 76, 81, 88].forEach((n, idx) => {
          playMarimbaNote(n, { gain: 0.15, duration: 0.28, delay: idx * 0.065, bell: true });
        });
        break;

      case 'mission_done':
        // Triumphant funky detective fanfare
        [60, 64, 67, 72].forEach((n, idx) => {
          playTone({
            freq: MIDI_TO_HZ(n),
            type: 'triangle',
            duration: 0.24,
            delay: idx * 0.075,
            gain: 0.16,
            filterFreq: 2400,
          });
        });
        // Final big chord
        [60, 64, 67, 72, 76].forEach((n) => {
          playTone({
            freq: MIDI_TO_HZ(n),
            type: 'sawtooth',
            duration: 0.55,
            delay: 0.32,
            gain: 0.07,
            filterFreq: 2000,
          });
        });
        break;

      case 'footstep': {
        const surf = opts.surface || 'stone';
        const pitch = 0.88 + Math.random() * 0.24;
        if (surf === 'water') {
          playNoise({ duration: 0.08, gain: 0.09, filterType: 'bandpass', filterFreq: 1400 * pitch, endFilterFreq: 600 });
        } else {
          playTone({
            freq: (surf === 'metal' ? 190 : 105) * pitch,
            endFreq: 48,
            type: 'sine',
            duration: 0.055,
            attack: 0.002,
            gain: 0.085,
          });
          playNoise({
            duration: 0.04,
            gain: 0.038,
            filterType: 'lowpass',
            filterFreq: (surf === 'metal' ? 2200 : 750) * pitch,
          });
        }
        break;
      }

      case 'jump':
        playTone({ freq: 185, endFreq: 420, type: 'sine', duration: 0.14, attack: 0.005, gain: 0.15 });
        playNoise({ duration: 0.09, gain: 0.05, filterType: 'bandpass', filterFreq: 900, endFilterFreq: 1900 });
        break;

      case 'flopper_throw':
        // Comedic fishy flutter whoosh
        playTone({ freq: 480, endFreq: 220, type: 'sine', duration: 0.18, gain: 0.15 });
        playTone({ freq: 340, endFreq: 580, type: 'triangle', duration: 0.12, delay: 0.05, gain: 0.1 });
        playNoise({ duration: 0.16, gain: 0.085, filterType: 'bandpass', filterFreq: 1600, endFilterFreq: 550, filterQ: 2 });
        break;

      case 'flopper_splat':
        // Hilarious wet fish SLAP!
        // 1) Sharp slap crack
        playNoise({ duration: 0.055, attack: 0.001, gain: 0.28, filterType: 'bandpass', filterFreq: 2100, endFilterFreq: 700, filterQ: 1.2 });
        // 2) Squelchy wet resonance
        playNoise({ duration: 0.18, delay: 0.02, gain: 0.19, filterType: 'bandpass', filterFreq: 950, endFilterFreq: 260, filterQ: 4.5 });
        // 3) Rubbery fishy boing-flop
        playTone({ freq: 310, endFreq: 95, type: 'sine', duration: 0.15, gain: 0.24 });
        playTone({ freq: 180, endFreq: 320, type: 'triangle', duration: 0.09, delay: 0.07, gain: 0.14 });
        break;

      case 'flopper_heal':
        // Bubbly aquatic shimmer
        [67, 72, 76, 79, 84].forEach((n, idx) => {
          playTone({
            freq: MIDI_TO_HZ(n),
            endFreq: MIDI_TO_HZ(n + 2),
            type: 'sine',
            duration: 0.16,
            delay: idx * 0.055,
            gain: 0.13,
          });
        });
        break;

      case 'voice_blip':
        playVoiceBlip(opts);
        break;

      case 'horn':
        // Classic dual-tone porksville car horn
        playTone({ freq: 385, type: 'sawtooth', duration: 0.28, attack: 0.01, gain: 0.13, filterFreq: 1350 });
        playTone({ freq: 485, type: 'sawtooth', duration: 0.28, attack: 0.01, gain: 0.13, filterFreq: 1450 });
        break;

      case 'siren_chirp':
        // Quick police "woop-woop!"
        playTone({ freq: 620, endFreq: 1220, type: 'triangle', duration: 0.14, attack: 0.006, gain: 0.16 });
        playTone({ freq: 640, endFreq: 1320, type: 'triangle', duration: 0.16, delay: 0.16, attack: 0.006, gain: 0.16 });
        break;

      case 'camera_shutter':
        playNoise({ duration: 0.032, attack: 0.001, gain: 0.22, filterType: 'highpass', filterFreq: 2400 });
        playTone({ freq: 1600, endFreq: 420, type: 'square', duration: 0.028, delay: 0.028, gain: 0.08 });
        playNoise({ duration: 0.04, delay: 0.055, gain: 0.14, filterType: 'bandpass', filterFreq: 3200 });
        break;

      case 'horror_sting':
        // Dramatic dissonant suspense hit
        playTone({ freq: 68, endFreq: 38, type: 'sine', duration: 0.7, attack: 0.01, gain: 0.28 });
        [61, 67, 73, 74].forEach((n, i) => {
          playTone({
            freq: MIDI_TO_HZ(n),
            endFreq: MIDI_TO_HZ(n) * 0.96,
            type: 'sawtooth',
            duration: 0.95,
            attack: 0.04,
            gain: 0.065,
            detune: (i - 1.5) * 14,
            filterFreq: 1500,
          });
        });
        break;

      case 'unlock':
        // Mechanical click + ascending cyber unlock chime
        playNoise({ duration: 0.04, gain: 0.12, filterType: 'bandpass', filterFreq: 1800 });
        playMarimbaNote(72, { gain: 0.16, duration: 0.16, delay: 0.04, bell: true });
        playMarimbaNote(79, { gain: 0.17, duration: 0.18, delay: 0.11, bell: true });
        playMarimbaNote(84, { gain: 0.2, duration: 0.28, delay: 0.18, bell: true });
        break;

      case 'door':
        playTone({ freq: 140, endFreq: 75, type: 'triangle', duration: 0.18, attack: 0.008, gain: 0.18 });
        playNoise({ duration: 0.15, gain: 0.09, filterType: 'bandpass', filterFreq: 450, endFilterFreq: 950 });
        break;

      default:
        playTone({ freq: 520, type: 'sine', duration: 0.06, gain: 0.09 });
        break;
    }
  }

  // --------------------------------------------------------------------------
  // SMOOTH PROCEDURAL CAR ENGINE HUM + POLICE SIREN WAIL
  // --------------------------------------------------------------------------
  function ensureEngineGraph() {
    const c = ensureContext();
    if (!c) return false;
    if (engineNodes) return true;
    try {
      const oscMain = c.createOscillator();
      const oscSub = c.createOscillator();
      const filter = c.createBiquadFilter();
      const gain = c.createGain();

      oscMain.type = 'sawtooth';
      oscSub.type = 'triangle';
      oscMain.frequency.value = 55;
      oscSub.frequency.value = 27.5;

      filter.type = 'lowpass';
      filter.frequency.value = 180;
      filter.Q.value = 2.0;

      gain.gain.value = 0.0001;

      oscMain.connect(filter);
      oscSub.connect(filter);
      filter.connect(gain);
      gain.connect(sfxGain);

      oscMain.start();
      oscSub.start();

      engineNodes = { oscMain, oscSub, filter, gain };

      // Police siren subgraph (wailing LFO-modulated tone)
      const sirenOsc = c.createOscillator();
      const sirenLfo = c.createOscillator();
      const sirenLfoGain = c.createGain();
      const sirenGain = c.createGain();

      sirenOsc.type = 'triangle';
      sirenOsc.frequency.value = 840;
      sirenLfo.type = 'sine';
      sirenLfo.frequency.value = 1.65;
      sirenLfoGain.gain.value = 250;
      sirenGain.gain.value = 0.0001;

      sirenLfo.connect(sirenLfoGain);
      sirenLfoGain.connect(sirenOsc.frequency);
      sirenOsc.connect(sirenGain);
      sirenGain.connect(sfxGain);

      sirenOsc.start();
      sirenLfo.start();

      sirenNodes = { sirenOsc, sirenLfo, sirenLfoGain, sirenGain };
      return true;
    } catch {
      return false;
    }
  }

  function updateEngine(speed = 0, active = false, isSiren = false) {
    if (disposed) return;
    if (!active && !engineNodes) return;
    if (!ensureEngineGraph() || !ctx) return;

    try {
      const now = ctx.currentTime;
      const absSpeed = Math.abs(Number(speed) || 0);
      const norm = clamp(absSpeed / 32, 0, 1.4);

      if (active && !muted) {
        const baseFreq = 48 + norm * 115;
        engineNodes.oscMain.frequency.setTargetAtTime(baseFreq, now, 0.06);
        engineNodes.oscSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.06);
        engineNodes.filter.frequency.setTargetAtTime(170 + norm * 420, now, 0.08);
        engineNodes.gain.gain.setTargetAtTime(0.065 + Math.min(norm, 1) * 0.06, now, 0.08);
      } else {
        engineNodes.gain.gain.setTargetAtTime(0.0001, now, 0.09);
      }

      if (sirenNodes) {
        const wantSiren = Boolean(active && isSiren && !muted);
        sirenNodes.sirenGain.gain.setTargetAtTime(wantSiren ? 0.085 : 0.0001, now, 0.07);
      }
    } catch {
      // Safe no-op
    }
  }

  // --------------------------------------------------------------------------
  // PUBLIC API
  // --------------------------------------------------------------------------
  function setMasterVolume(v) {
    masterVolume = clamp(Number(v) || 0, 0, 1);
    applyGainLevels();
  }

  function setMusicVolume(v) {
    musicVolume = clamp(Number(v) || 0, 0, 1);
    applyGainLevels();
  }

  function setMuted(b) {
    muted = Boolean(b);
    applyGainLevels();
    if (muted && engineNodes && ctx) {
      try {
        const now = ctx.currentTime;
        engineNodes.gain.gain.setTargetAtTime(0.0001, now, 0.03);
        if (sirenNodes) sirenNodes.sirenGain.gain.setTargetAtTime(0.0001, now, 0.03);
      } catch {
        // Ignore
      }
    }
  }

  function unlock() {
    ensureContext();
  }

  function getState() {
    return {
      masterVolume,
      musicVolume,
      muted,
      musicMode,
      ringtoneActive,
      ready: Boolean(ctx),
    };
  }

  function dispose() {
    disposed = true;
    playRingtone(false);
    setMusicMode('off');
    try {
      if (engineNodes) {
        engineNodes.oscMain.stop();
        engineNodes.oscSub.stop();
      }
      if (sirenNodes) {
        sirenNodes.sirenOsc.stop();
        sirenNodes.sirenLfo.stop();
      }
      if (ctx && typeof ctx.close === 'function') {
        ctx.close().catch(() => {});
      }
    } catch {
      // Ignore cleanup errors
    }
    engineNodes = null;
    sirenNodes = null;
    ctx = null;
  }

  return {
    unlock,
    setMasterVolume,
    setMusicVolume,
    setMuted,
    playRingtone,
    setMusicMode,
    sfx,
    updateEngine,
    getState,
    dispose,
  };
}
