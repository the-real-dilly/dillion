import type { SettingsState } from '../engine/types';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private settings: Pick<
    SettingsState,
    'masterVolume' | 'sfxVolume' | 'musicVolume' | 'muted' | 'musicEnabled'
  > = {
    masterVolume: 0.65,
    sfxVolume: 0.75,
    musicVolume: 0.35,
    muted: false,
    musicEnabled: false,
  };

  private ensureCtx(): AudioContext | null {
    if (this.settings.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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

  public syncSettings(s: SettingsState): void {
    this.settings = {
      masterVolume: s.masterVolume,
      sfxVolume: s.sfxVolume,
      musicVolume: s.musicVolume,
      muted: s.muted,
      musicEnabled: s.musicEnabled,
    };
    if (s.musicEnabled && !s.muted) {
      this.startMusic();
    } else {
      this.stopMusic();
    }
  }

  private gainVal(kind: 'sfx' | 'music', base = 0.25): number {
    if (this.settings.muted) return 0;
    const sub = kind === 'sfx' ? this.settings.sfxVolume : this.settings.musicVolume;
    return Math.max(0, Math.min(1, base * this.settings.masterVolume * sub));
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType,
    vol: number,
    delay = 0,
    endFreq?: number,
  ): void {
    const ctx = this.ensureCtx();
    if (!ctx || vol <= 0.001) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playCash(): void {
    const v = this.gainVal('sfx', 0.16);
    this.playTone(880, 0.09, 'triangle', v, 0);
    this.playTone(1318.5, 0.14, 'sine', v * 0.9, 0.055);
  }

  public playPurchase(): void {
    const v = this.gainVal('sfx', 0.2);
    this.playTone(440, 0.08, 'triangle', v, 0);
    this.playTone(554.37, 0.09, 'triangle', v, 0.05);
    this.playTone(659.25, 0.14, 'sine', v, 0.1);
  }

  public playBuild(): void {
    const v = this.gainVal('sfx', 0.22);
    this.playTone(150, 0.11, 'sawtooth', v * 0.7, 0, 70);
    this.playTone(220, 0.12, 'triangle', v * 0.85, 0.09, 130);
    this.playTone(523.25, 0.16, 'sine', v * 0.7, 0.16);
  }

  public playUnlock(): void {
    const v = this.gainVal('sfx', 0.22);
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => this.playTone(n, 0.2, 'triangle', v, i * 0.065));
  }

  public playAchievement(): void {
    const v = this.gainVal('sfx', 0.24);
    const notes = [587.33, 739.99, 880, 1174.66];
    notes.forEach((n, i) => this.playTone(n, 0.28, 'sine', v, i * 0.08));
  }

  public playPrestige(): void {
    const v = this.gainVal('sfx', 0.26);
    const chord = [261.63, 329.63, 392.0, 523.25, 659.25, 783.99];
    chord.forEach((n, i) => this.playTone(n, 0.8, 'sine', v * 0.65, i * 0.07));
  }

  public startMusic(): void {
    if (this.musicTimer !== null || typeof window === 'undefined') return;
    // Soft ambient financial-lounge chord arpeggio (D minor 9 / G13 / Cmaj9 / Am9)
    const chords = [
      [146.83, 220.0, 261.63, 329.63],
      [196.0, 246.94, 329.63, 392.0],
      [130.81, 196.0, 246.94, 293.66],
      [110.0, 164.81, 220.0, 261.63],
    ];
    this.musicTimer = window.setInterval(() => {
      if (this.settings.muted || !this.settings.musicEnabled) return;
      const chord = chords[Math.floor(this.musicStep / 4) % chords.length];
      const note = chord[this.musicStep % chord.length];
      const v = this.gainVal('music', 0.07);
      this.playTone(note, 0.9, 'sine', v);
      this.musicStep++;
    }, 650);
  }

  public stopMusic(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const soundEngine = new SoundEngine();
