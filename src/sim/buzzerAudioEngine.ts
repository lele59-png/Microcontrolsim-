class BuzzerAudioEngine {
  private ctx: AudioContext | null = null;
  private osc: OscillatorNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private gain: GainNode | null = null;
  private enabled = true;
  private currentFreq = 0;
  private isPlaying = false;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.stop();
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  /**
   * Must be called synchronously inside user gestures (Play, Step, pointerdown, keydown)
   * so Chrome/Android WebView/Electron autoplay policies unlock Web Audio immediately.
   */
  unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => undefined);
      }
      // Play a 1-sample silent buffer to prime audio output on strict WebViews
      const buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      src.start(0);
      src.onended = () => {
        try {
          src.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore unlock errors
    }
  }

  playTestBeep(freqHz = 2000, durationMs = 220): void {
    if (!this.enabled) return;
    this.unlock();
    const ctx = this.ensureContext();
    if (!ctx) return;
    const freq = Math.max(60, Math.min(12000, Number(freqHz) || 2000));
    const durSec = Math.max(0.06, Math.min(1.5, durationMs / 1000));
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.min(6000, Math.max(2400, freq * 2.5)), now);
      filter.Q.setValueAtTime(0.9, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.012);
      gain.gain.setValueAtTime(0.14, now + Math.max(0.02, durSec - 0.025));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durSec);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + durSec + 0.015);
      osc.onended = () => {
        try {
          osc.disconnect();
          filter.disconnect();
          gain.disconnect();
        } catch {
          // ignore cleanup race
        }
      };
    } catch {
      // ignore test beep errors
    }
  }

  update(active: boolean, freqHz: number): void {
    if (!this.enabled || !active || freqHz < 40 || freqHz > 12000) {
      this.stop();
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    if (!this.isPlaying || !this.osc || !this.gain || !this.filter) {
      try {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        osc.type = 'square';
        osc.frequency.setValueAtTime(freqHz, now);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(Math.min(6500, Math.max(2600, freqHz * 2.6)), now);
        filter.Q.setValueAtTime(0.9, now);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.14, now + 0.014);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);

        this.osc = osc;
        this.filter = filter;
        this.gain = gain;
        this.isPlaying = true;
        this.currentFreq = freqHz;
      } catch {
        this.isPlaying = false;
      }
      return;
    }

    if (Math.abs(this.currentFreq - freqHz) > 2) {
      this.currentFreq = freqHz;
      try {
        const now = ctx.currentTime;
        this.osc.frequency.setTargetAtTime(freqHz, now, 0.008);
        this.filter.frequency.setTargetAtTime(
          Math.min(6500, Math.max(2600, freqHz * 2.6)),
          now,
          0.01
        );
      } catch {
        // ignore audio context teardown race
      }
    }
  }

  stop(): void {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    this.currentFreq = 0;

    const osc = this.osc;
    const filter = this.filter;
    const gain = this.gain;
    this.osc = null;
    this.filter = null;
    this.gain = null;

    try {
      const now = this.ctx?.currentTime ?? 0;
      if (gain && this.ctx) {
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value || 0.14), now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);
      }
      if (osc) {
        osc.onended = () => {
          try {
            osc.disconnect();
            filter?.disconnect();
            gain?.disconnect();
          } catch {
            // ignore cleanup race
          }
        };
        osc.stop(now + 0.028);
      } else {
        filter?.disconnect();
        gain?.disconnect();
      }
    } catch {
      try {
        osc?.disconnect();
        filter?.disconnect();
        gain?.disconnect();
      } catch {
        // ignore
      }
    }
  }
}

export const buzzerAudioEngine = new BuzzerAudioEngine();
