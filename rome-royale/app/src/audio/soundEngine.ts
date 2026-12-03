class RomanSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  private noiseBuf: AudioBuffer | null = null;
  private amb: { nodes: AudioNode[]; srcs: AudioScheduledSourceNode[]; crowd: GainNode } | null = null;
  private drumTimer: number | null = null;
  private crowdLevel = 0.3;

  public setMuted(m: boolean): void {
    this.muted = m;
    if (m) {
      this.stopAmbience();
      this.stopDrums();
    }
  }

  private noise(ctx: AudioContext): AudioBuffer {
    if (!this.noiseBuf) {
      const len = Math.floor(ctx.sampleRate * 2);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      // Slightly pinked noise (cheap one-pole filter) for a softer, more natural texture
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = last * 0.55 + w * 0.45;
        d[i] = last * 1.6;
      }
      this.noiseBuf = buf;
    }
    return this.noiseBuf;
  }

  /** Filtered noise burst with an optional filter sweep. */
  private burst(
    dur: number,
    vol: number,
    type: BiquadFilterType,
    f0: number,
    f1: number,
    q = 0.8,
    delay = 0,
    attack = 0.01,
  ): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise(ctx);
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, now);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(vol, now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(f);
    f.connect(g);
    g.connect(ctx.destination);
    src.start(now, Math.random() * 1.5);
    src.stop(now + dur + 0.05);
  }

  private ensure(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      try {
        this.ctx = new AC();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    dur: number,
    type: OscillatorType,
    vol = 0.14,
    delay = 0,
    endFreq?: number,
  ): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + dur);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  public playHorn(): void {
    // Roman Cornu brass fanfare!
    this.tone(196, 0.35, 'sawtooth', 0.11, 0);
    this.tone(293.66, 0.38, 'sawtooth', 0.12, 0.14);
    this.tone(392, 0.55, 'sawtooth', 0.13, 0.28);
  }

  public playDeploy(isLegendary = false): void {
    this.tone(160, 0.12, 'triangle', 0.18, 0, 75);
    this.tone(420, 0.1, 'sine', 0.1, 0.03, 560);
    if (isLegendary) {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
        this.tone(f, 0.22, 'triangle', 0.12, 0.04 + i * 0.05),
      );
    }
  }

  public playSpell(kind: string): void {
    if (kind === 'lightning') {
      this.tone(920, 0.18, 'sawtooth', 0.16, 0, 120);
      this.tone(140, 0.28, 'square', 0.12, 0.04, 48);
    } else if (kind === 'greek_fire') {
      this.tone(240, 0.36, 'sawtooth', 0.16, 0, 52);
      this.tone(110, 0.42, 'triangle', 0.16, 0.05, 38);
    } else {
      for (let i = 0; i < 4; i++) {
        this.tone(680 - i * 70, 0.09, 'triangle', 0.09, i * 0.045, 220);
      }
    }
  }

  public playQuake(): void {
    // Bronze colossus landing: deep thud + rumble
    this.tone(90, 0.5, 'sine', 0.24, 0, 32);
    this.tone(55, 0.7, 'triangle', 0.2, 0.03, 28);
    this.tone(180, 0.18, 'square', 0.06, 0, 60);
    this.burst(0.8, 0.14, 'lowpass', 1200, 90, 0.6);
  }

  public playEvolve(): void {
    [392, 523.25, 698.46, 932.33].forEach((f, i) => this.tone(f, 0.24, 'triangle', 0.11, i * 0.06));
    this.tone(1396.9, 0.4, 'sine', 0.07, 0.24);
  }

  public playAbility(): void {
    this.tone(220, 0.16, 'square', 0.09, 0, 330);
    this.tone(440, 0.3, 'triangle', 0.12, 0.08);
    this.tone(660, 0.36, 'triangle', 0.1, 0.16);
  }

  public playAlert(urgent: boolean): void {
    const notes = urgent ? [440, 440, 587.33] : [523.25, 659.25];
    notes.forEach((n, i) => this.tone(n, 0.18, 'sawtooth', 0.09, i * 0.16));
  }

  public playCrown(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((n, i) =>
      this.tone(n, 0.3, 'triangle', 0.15, i * 0.08),
    );
  }

  public playVictory(won: boolean): void {
    const notes = won ? [293.66, 369.99, 440, 587.33] : [293.66, 261.63, 220, 174.61];
    notes.forEach((n, i) => this.tone(n, 0.45, won ? 'triangle' : 'sawtooth', 0.13, i * 0.12));
  }

  /** Masonry collapse / heavy impact: sub thump + crumbling noise. */
  public playExplosion(big = false): void {
    this.tone(big ? 70 : 95, big ? 0.9 : 0.45, 'sine', big ? 0.32 : 0.22, 0, 28);
    this.burst(big ? 1.6 : 0.6, big ? 0.32 : 0.2, 'lowpass', 2400, 140, 0.7);
    if (big) {
      for (let i = 0; i < 6; i++) this.burst(0.18, 0.08, 'bandpass', 900 + Math.random() * 900, 400, 2, 0.15 + i * 0.13 + Math.random() * 0.06);
    }
  }

  /** Swelling crowd roar from the stands. */
  public playCrowdRoar(strength = 1): void {
    const v = 0.11 * strength;
    this.burst(2.2, v, 'bandpass', 700, 1100, 0.6, 0, 0.35);
    this.burst(2.0, v * 0.7, 'bandpass', 1500, 1900, 1.2, 0.08, 0.4);
    this.bumpCrowd(0.5 * strength);
  }

  public playThunder(): void {
    this.burst(2.6, 0.22, 'lowpass', 900, 60, 0.5, 0.05, 0.04);
    this.tone(48, 1.6, 'sine', 0.16, 0.05, 30);
  }

  /** Air rush used by camera sweeps and card fly-ins. */
  public playWhoosh(long = false): void {
    this.burst(long ? 1.4 : 0.32, long ? 0.08 : 0.06, 'bandpass', long ? 300 : 600, long ? 2200 : 2600, 1.4, 0, long ? 0.6 : 0.08);
  }

  /** Divine light pillar for legendary / champion entrances. */
  public playEntrance(): void {
    [261.63, 329.63, 392, 523.25].forEach((f, i) => this.tone(f, 1.1, 'sawtooth', 0.045, i * 0.02));
    [523.25, 659.25, 783.99].forEach((f, i) => this.tone(f, 0.9, 'triangle', 0.06, 0.12 + i * 0.09));
    this.burst(1.0, 0.06, 'highpass', 3000, 6000, 0.7, 0, 0.3);
  }

  /** End-of-match stinger: brass triumph with crowd, or a low mournful horn. */
  public playStinger(won: boolean | null): void {
    if (won === false) {
      [196, 185, 155.56, 130.81].forEach((f, i) => this.tone(f, 0.75, 'sawtooth', 0.09, i * 0.3, f * 0.97));
      this.tone(65.41, 2.2, 'sine', 0.18, 0.2);
      this.burst(2.4, 0.06, 'lowpass', 500, 200, 0.5, 0.3, 0.6);
      return;
    }
    const chord = won === null ? [293.66, 349.23, 440] : [261.63, 329.63, 392, 523.25];
    // Fanfare call then a held chord
    [392, 392, 523.25].forEach((f, i) => this.tone(f, 0.18, 'sawtooth', 0.1, i * 0.14));
    chord.forEach((f) => {
      this.tone(f, 1.8, 'sawtooth', 0.06, 0.45);
      this.tone(f * 1.005, 1.8, 'sawtooth', 0.04, 0.45);
    });
    this.tone(130.81, 1.9, 'triangle', 0.14, 0.45);
    if (won) this.playCrowdRoar(1.4);
  }

  /** Looped crowd murmur (plus rain when it pours). */
  public startAmbience(opts: { rain?: boolean; night?: boolean } = {}): void {
    this.stopAmbience();
    const ctx = this.ensure();
    if (!ctx) return;
    const nodes: AudioNode[] = [];
    const srcs: AudioScheduledSourceNode[] = [];
    const src = ctx.createBufferSource();
    src.buffer = this.noise(ctx);
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = opts.night ? 650 : 850;
    bp.Q.value = 0.7;
    const crowd = ctx.createGain();
    crowd.gain.value = 0.0001;
    // slow swell so the murmur breathes
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.23;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 0.012;
    lfo.connect(lfoG);
    lfoG.connect(crowd.gain);
    src.connect(bp);
    bp.connect(crowd);
    crowd.connect(ctx.destination);
    src.start();
    lfo.start();
    srcs.push(src, lfo);
    nodes.push(bp, crowd, lfoG);
    if (opts.rain) {
      const r = ctx.createBufferSource();
      r.buffer = this.noise(ctx);
      r.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1800;
      const rg = ctx.createGain();
      rg.gain.value = 0.035;
      r.connect(hp);
      hp.connect(rg);
      rg.connect(ctx.destination);
      r.start(0, 0.7);
      srcs.push(r);
      nodes.push(hp, rg);
    }
    this.amb = { nodes, srcs, crowd };
    this.setCrowd(this.crowdLevel);
  }

  public stopAmbience(): void {
    if (!this.amb) return;
    for (const s of this.amb.srcs) {
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
    }
    for (const n of this.amb.nodes) n.disconnect();
    this.amb = null;
  }

  /** 0..1 crowd excitement; the murmur follows it smoothly. */
  public setCrowd(level: number): void {
    this.crowdLevel = Math.max(0, Math.min(1, level));
    if (!this.amb || !this.ctx) return;
    this.amb.crowd.gain.setTargetAtTime(0.025 + this.crowdLevel * 0.075, this.ctx.currentTime, 0.4);
  }

  private bumpCrowd(by: number): void {
    this.setCrowd(this.crowdLevel + by);
  }

  /** War drums: steady march for 2x Aureus, urgent pattern for sudden death. */
  public startDrums(urgent: boolean): void {
    this.stopDrums();
    if (!this.ensure()) return;
    const pattern = urgent ? [1, 0, 0.6, 0.8, 1, 0, 0.6, 0] : [1, 0, 0, 0, 0.7, 0, 0, 0];
    const beat = urgent ? 0.2 : 0.26;
    let i = 0;
    this.drumTimer = window.setInterval(() => {
      const v = pattern[i % pattern.length];
      i++;
      if (!v || !this.ctx || this.muted) return;
      this.tone(i % 4 === 1 ? 72 : 96, 0.32, 'sine', 0.16 * v, 0, 42);
      this.burst(0.07, 0.05 * v, 'bandpass', 1800, 900, 1.5);
    }, beat * 1000);
  }

  public stopDrums(): void {
    if (this.drumTimer !== null) window.clearInterval(this.drumTimer);
    this.drumTimer = null;
  }

  public playChest(): void {
    [440, 554.37, 659.25, 880, 1108.73].forEach((n, i) =>
      this.tone(n, 0.26, 'sine', 0.14, i * 0.07),
    );
  }
}

export const soundEngine = new RomanSoundEngine();
