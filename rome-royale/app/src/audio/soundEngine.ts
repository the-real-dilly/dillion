class RomanSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  public setMuted(m: boolean): void {
    this.muted = m;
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

  public playChest(): void {
    [440, 554.37, 659.25, 880, 1108.73].forEach((n, i) =>
      this.tone(n, 0.26, 'sine', 0.14, i * 0.07),
    );
  }
}

export const soundEngine = new RomanSoundEngine();
