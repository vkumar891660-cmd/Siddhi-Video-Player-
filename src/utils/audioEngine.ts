import type { EqualizerPreset, EqualizerSettings } from '../types/player';

export const EQ_FREQUENCIES = [60, 230, 910, 3600, 14000] as const;
export const EQ_LABELS = ['60Hz', '230Hz', '910Hz', '3.6kHz', '14kHz'] as const;

export const EQ_PRESETS: Record<EqualizerPreset, { label: string; bands: [number, number, number, number, number] }> = {
  flat: { label: 'Flat', bands: [0, 0, 0, 0, 0] },
  bass: { label: 'Bass Boost', bands: [8, 5, 1, 0, 2] },
  cinema: { label: 'Cinema', bands: [6, 3, -1, 3, 5] },
  vocal: { label: 'Vocal', bands: [-2, 1, 5, 4, 1] },
  treble: { label: 'Treble', bands: [-1, 0, 1, 5, 8] },
  night: { label: 'Night Mode', bands: [2, 1, 2, -2, -4] },
};

class SiddhiAudioEngine {
  private ctx: AudioContext | null = null;
  private filters: BiquadFilterNode[] = [];
  private masterGain: GainNode | null = null;
  private mediaSources = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();
  private synthOscs: OscillatorNode[] = [];
  private synthGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.filters = EQ_FREQUENCIES.map((freq, idx) => {
        const filter = this.ctx!.createBiquadFilter();
        filter.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
        filter.frequency.value = freq;
        filter.Q.value = 1.05;
        filter.gain.value = 0;
        return filter;
      });
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 1;
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 64;

      for (let i = 0; i < this.filters.length - 1; i++) {
        this.filters[i].connect(this.filters[i + 1]);
      }
      this.filters[this.filters.length - 1].connect(this.masterGain);
      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public attachVideoElement(video: HTMLVideoElement): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.filters.length) return;
    if (this.mediaSources.has(video)) return;
    try {
      const source = ctx.createMediaElementSource(video);
      source.connect(this.filters[0]);
      this.mediaSources.set(video, source);
    } catch {
      // Element already connected or cross-origin restricted
    }
  }

  public applySettings(eq: EqualizerSettings, volume: number, muted: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain) return;
    this.filters.forEach((f, idx) => {
      const targetGain = eq.enabled ? eq.bands[idx] : 0;
      f.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.04);
    });
    const finalGain = muted ? 0 : Math.min(2.2, volume * (eq.enabled ? eq.audioBoost : 1));
    this.masterGain.gain.setTargetAtTime(finalGain, ctx.currentTime, 0.04);
  }

  public startShowcaseAmbience(scene: string, volume: number, muted: boolean, eq: EqualizerSettings): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.filters.length) return;
    this.stopShowcaseAmbience();

    const chordMap: Record<string, number[]> = {
      ocean: [110, 164.81, 220],
      aurora: [130.81, 196, 261.63],
      orbital: [98, 146.83, 220],
      monsoon: [123.47, 185, 246.94],
      canyon: [146.83, 220, 293.66],
      pulse: [110, 220, 329.63],
      prism: [138.59, 207.65, 277.18],
    };
    const freqs = chordMap[scene] ?? chordMap.ocean;

    const synthGain = ctx.createGain();
    synthGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    synthGain.gain.exponentialRampToValueAtTime(0.045, ctx.currentTime + 0.6);
    synthGain.connect(this.filters[0]);
    this.synthGain = synthGain;

    this.synthOscs = freqs.map((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'sine' : idx === 1 ? 'triangle' : 'sine';
      osc.frequency.value = freq;
      osc.detune.value = idx === 2 ? 4 : idx === 1 ? -3 : 0;
      const g = ctx.createGain();
      g.gain.value = idx === 0 ? 0.5 : 0.25;
      osc.connect(g);
      g.connect(synthGain);
      osc.start();
      return osc;
    });

    this.applySettings(eq, volume, muted);
  }

  public stopShowcaseAmbience(): void {
    if (this.synthGain && this.ctx) {
      try {
        this.synthGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
      } catch {
        // ignore
      }
    }
    const oscs = this.synthOscs;
    this.synthOscs = [];
    this.synthGain = null;
    window.setTimeout(() => {
      oscs.forEach((osc) => {
        try {
          osc.stop();
          osc.disconnect();
        } catch {
          // ignore
        }
      });
    }, 180);
  }

  public getFrequencyData(): Uint8Array | null {
    if (!this.analyser) return null;
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteFrequencyData(data);
    return data;
  }
}

export const audioEngine = new SiddhiAudioEngine();
