export class SoundFX {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock(): void {
    this.ensureContext();
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      const len = Math.floor(this.ctx.sampleRate * 0.6);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.14,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freqStart), now);
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(40, freqEnd),
      now + duration
    );

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noiseBurst(
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q: number,
    duration: number,
    gainPeak = 0.1,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freqStart, now);
    filter.frequency.exponentialRampToValueAtTime(freqEnd, now + duration);
    filter.Q.value = q;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  public uiTap(): void {
    this.tone(540, 680, 0.055, 'sine', 0.08);
  }

  public cupPlace(): void {
    this.tone(240, 140, 0.09, 'triangle', 0.16);
    this.tone(520, 640, 0.06, 'sine', 0.08, 0.02);
  }

  public iceClink(): void {
    this.tone(2200, 2450, 0.075, 'triangle', 0.1);
    this.tone(3100, 3450, 0.09, 'sine', 0.08, 0.045);
    this.tone(2750, 2600, 0.07, 'sine', 0.06, 0.09);
  }

  public liquidPour(): void {
    this.noiseBurst('bandpass', 650, 1350, 2.2, 0.24, 0.09);
    this.tone(320, 490, 0.19, 'sine', 0.07, 0.02);
  }

  public bobaPlop(): void {
    this.tone(340, 760, 0.08, 'sine', 0.14);
    this.tone(420, 880, 0.075, 'sine', 0.11, 0.055);
    this.tone(490, 960, 0.07, 'sine', 0.09, 0.105);
  }

  public fizz(): void {
    this.noiseBurst('highpass', 3600, 6400, 1.4, 0.34, 0.11);
    this.tone(1400, 2200, 0.04, 'sine', 0.05, 0.06);
    this.tone(1800, 2600, 0.04, 'sine', 0.05, 0.14);
  }

  public blend(): void {
    this.tone(150, 260, 0.28, 'sawtooth', 0.06);
    this.noiseBurst('bandpass', 480, 920, 3.0, 0.28, 0.08);
    this.tone(520, 660, 0.08, 'triangle', 0.08, 0.22);
  }

  public whipPipe(): void {
    this.noiseBurst('bandpass', 900, 1750, 1.8, 0.2, 0.09);
    this.tone(440, 620, 0.14, 'sine', 0.08);
  }

  public sprinkle(): void {
    this.tone(920, 1180, 0.04, 'triangle', 0.08, 0);
    this.tone(1120, 1360, 0.04, 'triangle', 0.08, 0.05);
    this.tone(1280, 1540, 0.045, 'triangle', 0.08, 0.1);
  }

  public strawSnap(): void {
    this.tone(680, 1480, 0.085, 'triangle', 0.14);
    this.tone(1480, 1860, 0.06, 'sine', 0.1, 0.05);
  }

  public beltNudge(): void {
    this.tone(260, 330, 0.045, 'triangle', 0.07);
  }

  public ticketSlam(): void {
    this.noiseBurst('bandpass', 1100, 700, 1.2, 0.06, 0.07);
    this.tone(1046, 1046, 0.14, 'sine', 0.1, 0.01);
  }

  public servePerfect(streak: number): void {
    const semitoneBoost = Math.min(7, Math.max(0, streak - 1));
    const ratio = Math.pow(2, semitoneBoost / 12);
    this.tone(523.25 * ratio, 523.25 * ratio, 0.11, 'triangle', 0.13, 0);
    this.tone(659.25 * ratio, 659.25 * ratio, 0.11, 'triangle', 0.13, 0.07);
    this.tone(783.99 * ratio, 783.99 * ratio, 0.14, 'triangle', 0.14, 0.14);
    this.tone(1046.5 * ratio, 1046.5 * ratio, 0.24, 'sine', 0.14, 0.21);
  }

  public serveWrong(): void {
    this.tone(310, 210, 0.16, 'sawtooth', 0.08, 0);
    this.tone(220, 145, 0.22, 'sawtooth', 0.08, 0.12);
  }

  public handoff(): void {
    this.tone(440, 880, 0.18, 'sine', 0.11);
    this.tone(660, 1120, 0.16, 'triangle', 0.09, 0.07);
  }

  public shiftClear(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, idx) => {
      this.tone(n, n, idx === 4 ? 0.35 : 0.12, 'triangle', 0.13, idx * 0.085);
    });
  }
}
