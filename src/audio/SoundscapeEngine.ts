import * as THREE from 'three';

/**
 * Extensible Spatial Audio Interface:
 * Allows swapping procedural synth sources with real licensed CC0 field recordings
 * routed through Web Audio HRTF PannerNodes without refactoring scene callers.
 */
export interface IAudioSourceProvider {
  readonly id: string;
  start(ctx: AudioContext, destination: AudioNode): void;
  stop(): void;
}

export interface BufferAudioProviderOptions {
  id: string;
  url: string;
  loop?: boolean;
  baseGain?: number;
  lowpassHz?: number;
  spatial?: {
    refDistance?: number;
    maxDistance?: number;
    rolloffFactor?: number;
    position?: [number, number, number];
  };
  onReady?: () => void;
}

/**
 * Real-recording AudioBuffer provider with optional low-pass shaping & Web Audio HRTF spatialization.
 * Fails gracefully so callers can keep procedural fallback beds running if fetch/decode fails.
 */
export class BufferAudioProvider implements IAudioSourceProvider {
  public readonly id: string;
  private readonly options: BufferAudioProviderOptions;
  private source: AudioBufferSourceNode | null = null;
  private gainNode: GainNode | null = null;
  private filterNode: BiquadFilterNode | null = null;
  private pannerNode: PannerNode | null = null;
  private stopped = false;
  private ready = false;

  constructor(options: BufferAudioProviderOptions) {
    this.id = options.id;
    this.options = options;
  }

  public isReady(): boolean {
    return this.ready;
  }

  public start(ctx: AudioContext, destination: AudioNode): void {
    this.stopped = false;

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    this.gainNode = gain;

    let tail: AudioNode = gain;
    if (this.options.lowpassHz) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = this.options.lowpassHz;
      tail.connect(filter);
      tail = filter;
      this.filterNode = filter;
    }

    if (this.options.spatial) {
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = this.options.spatial.refDistance ?? 3.5;
      panner.maxDistance = this.options.spatial.maxDistance ?? 42;
      panner.rolloffFactor = this.options.spatial.rolloffFactor ?? 1.05;
      if (this.options.spatial.position) {
        panner.positionX.value = this.options.spatial.position[0];
        panner.positionY.value = this.options.spatial.position[1];
        panner.positionZ.value = this.options.spatial.position[2];
      }
      tail.connect(panner);
      tail = panner;
      this.pannerNode = panner;
    }

    tail.connect(destination);
    void this.loadAndPlay(ctx, gain);
  }

  private async loadAndPlay(ctx: AudioContext, gain: GainNode): Promise<void> {
    try {
      const res = await fetch(this.options.url);
      if (!res.ok || this.stopped) return;
      const buf = await res.arrayBuffer();
      if (this.stopped) return;
      const audioBuffer = await ctx.decodeAudioData(buf);
      if (this.stopped) return;

      const src = ctx.createBufferSource();
      src.buffer = audioBuffer;
      src.loop = this.options.loop ?? true;
      src.connect(gain);
      src.start();
      this.source = src;
      this.ready = true;
      gain.gain.setTargetAtTime(this.options.baseGain ?? 0.4, ctx.currentTime, 0.45);
      this.options.onReady?.();
    } catch {
      // Keep procedural synth fallback active when offline or codec unsupported
    }
  }

  public setPosition(x: number, y: number, z: number, now: number): void {
    if (!this.pannerNode) return;
    this.pannerNode.positionX.setTargetAtTime(x, now, 0.06);
    this.pannerNode.positionY.setTargetAtTime(y, now, 0.06);
    this.pannerNode.positionZ.setTargetAtTime(z, now, 0.06);
  }

  public setGain(value: number, now: number, timeConstant = 0.18): void {
    if (!this.gainNode || !this.ready) return;
    this.gainNode.gain.setTargetAtTime(value, now, timeConstant);
  }

  public setFilterFrequency(hz: number, now: number): void {
    if (!this.filterNode) return;
    this.filterNode.frequency.setTargetAtTime(hz, now, 0.25);
  }

  public stop(): void {
    this.stopped = true;
    this.ready = false;
    if (this.source) {
      try {
        this.source.stop();
      } catch {
        // Already stopped
      }
      this.source.disconnect();
      this.source = null;
    }
    this.gainNode?.disconnect();
    this.filterNode?.disconnect();
    this.pannerNode?.disconnect();
  }
}

/**
 * Restrained, Immersive Winter Night Soundscape Engine (Web Audio API):
 * - Ginzan River spatial stream (HRTF PannerNode tracking nearest point along X=0 river channel)
 * - Soft winter night wind reacting live to snowfall intensity
 * - Surface-aware muted footsteps (wet snow stone crunch vs hollow wooden bridge plank)
 * - Extensible buffer slot ready for real CC0 field recordings
 */
export class SoundscapeEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private riverGain: GainNode | null = null;
  private riverPanner: PannerNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private waterfallGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = true;
  private volume = 0.65;
  private initialized = false;
  private customProviders: IAudioSourceProvider[] = [];
  private riverProvider: BufferAudioProvider | null = null;
  private windProvider: BufferAudioProvider | null = null;
  private waterfallProvider: BufferAudioProvider | null = null;
  private riverSynthStop: (() => void) | null = null;
  private windSynthStop: (() => void) | null = null;
  private waterfallSynthStop: (() => void) | null = null;
  private cleanupTimers: number[] = [];
  private readonly listenerFwd = new THREE.Vector3();
  private readonly listenerUp = new THREE.Vector3();

  public isMuted(): boolean {
    return this.muted;
  }

  public getVolume(): number {
    return this.volume;
  }

  public registerExternalProvider(provider: IAudioSourceProvider): void {
    this.customProviders.push(provider);
    if (this.initialized && this.ctx && this.masterGain) {
      provider.start(this.ctx, this.masterGain);
    }
  }

  public async toggleMute(): Promise<boolean> {
    if (!this.initialized) {
      this.initContext();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    this.muted = !this.muted;
    this.applyMasterVolume();
    return this.muted;
  }

  public setVolume(v: number): void {
    this.volume = THREE.MathUtils.clamp(v, 0, 1);
    this.applyMasterVolume();
  }

  private applyMasterVolume(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.muted ? 0.0 : this.volume;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.12);
  }

  private createNoiseBuffer(ctx: AudioContext, seconds = 4): AudioBuffer {
    const len = ctx.sampleRate * seconds;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Pink-ish noise via Paul Kellet filter for natural organic river & wind timbre
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
      b6 = white * 0.115926;
    }
    return buf;
  }

  private initContext(): void {
    if (this.initialized) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    this.masterGain = master;

    this.noiseBuffer = this.createNoiseBuffer(ctx, 5);

    // 1. Spatialized Ginzan River Stream (HRTF PannerNode along X=0 channel)
    const riverSrc = ctx.createBufferSource();
    riverSrc.buffer = this.noiseBuffer;
    riverSrc.loop = true;

    const riverLow = ctx.createBiquadFilter();
    riverLow.type = 'lowpass';
    riverLow.frequency.value = 780;

    const riverBand = ctx.createBiquadFilter();
    riverBand.type = 'bandpass';
    riverBand.frequency.value = 440;
    riverBand.Q.value = 0.7;

    const riverLfo = ctx.createOscillator();
    riverLfo.frequency.value = 0.18;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 95;
    riverLfo.connect(lfoGain).connect(riverBand.frequency);
    riverLfo.start();

    const riverGain = ctx.createGain();
    riverGain.gain.value = 0.42;
    this.riverGain = riverGain;

    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 3.2;
    panner.maxDistance = 36;
    panner.rolloffFactor = 1.1;
    this.riverPanner = panner;

    riverSrc.connect(riverLow).connect(riverBand).connect(riverGain).connect(panner).connect(master);
    riverSrc.start();
    this.riverSynthStop = () => {
      try { riverSrc.stop(); } catch { /* already stopped */ }
      try { riverLfo.stop(); } catch { /* already stopped */ }
      riverSrc.disconnect();
      riverLfo.disconnect();
      lfoGain.disconnect();
      riverLow.disconnect();
      riverBand.disconnect();
      riverGain.disconnect();
      panner.disconnect();
    };

    // 2. Cold Winter Night Wind (soft resonant low-pass air bed reacting to snowfall)
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this.noiseBuffer;
    windSrc.loop = true;
    windSrc.playbackRate.value = 0.65;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 210;
    windFilter.Q.value = 2.4;
    this.windFilter = windFilter;

    const windGain = ctx.createGain();
    windGain.gain.value = 0.14;
    this.windGain = windGain;

    windSrc.connect(windFilter).connect(windGain).connect(master);
    windSrc.start();
    this.windSynthStop = () => {
      try { windSrc.stop(); } catch { /* already stopped */ }
      windSrc.disconnect();
      windFilter.disconnect();
      windGain.disconnect();
    };

    for (const p of this.customProviders) {
      p.start(ctx, master);
    }

    // 3. Real CC0 / Public Domain recordings via BufferAudioProvider (crossfades out & stops synth fallback once decoded)
    this.riverProvider = new BufferAudioProvider({
      id: 'ginzan-river-stream',
      url: '/assets/audio/ginzan_river_stream.ogg',
      baseGain: 0.45,
      spatial: {
        refDistance: 3.2,
        maxDistance: 42,
        rolloffFactor: 1.05,
        position: [0, -1.35, 0],
      },
      onReady: () => {
        if (this.ctx && this.riverGain) {
          this.riverGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.35);
          const tid = window.setTimeout(() => {
            this.riverSynthStop?.();
            this.riverSynthStop = null;
          }, 1400);
          this.cleanupTimers.push(tid);
        }
      },
    });
    this.riverProvider.start(ctx, master);

    this.windProvider = new BufferAudioProvider({
      id: 'winter-night-wind',
      url: '/assets/audio/winter_night_wind.ogg',
      baseGain: 0.16,
      lowpassHz: 420,
      onReady: () => {
        if (this.ctx && this.windGain) {
          this.windGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.35);
          const tid = window.setTimeout(() => {
            this.windSynthStop?.();
            this.windSynthStop = null;
          }, 1400);
          this.cleanupTimers.push(tid);
        }
      },
    });
    this.windProvider.start(ctx, master);

    // 4. North Shirogane Waterfall Spatial Roar (HRTF anchored at [0, 4.0, -67.0] w/ procedural fallback)
    const wfSrc = ctx.createBufferSource();
    wfSrc.buffer = this.noiseBuffer;
    wfSrc.loop = true;
    wfSrc.playbackRate.value = 0.78;

    const wfLow = ctx.createBiquadFilter();
    wfLow.type = 'lowpass';
    wfLow.frequency.value = 620;

    const wfGain = ctx.createGain();
    wfGain.gain.value = 0.52;
    this.waterfallGain = wfGain;

    const wfPanner = ctx.createPanner();
    wfPanner.panningModel = 'HRTF';
    wfPanner.distanceModel = 'inverse';
    wfPanner.refDistance = 9.0;
    wfPanner.maxDistance = 72;
    wfPanner.rolloffFactor = 1.25;
    wfPanner.positionX.value = 0;
    wfPanner.positionY.value = 4.0;
    wfPanner.positionZ.value = -67.0;

    wfSrc.connect(wfLow).connect(wfGain).connect(wfPanner).connect(master);
    wfSrc.start();
    this.waterfallSynthStop = () => {
      try { wfSrc.stop(); } catch { /* already stopped */ }
      wfSrc.disconnect();
      wfLow.disconnect();
      wfGain.disconnect();
      wfPanner.disconnect();
    };

    this.waterfallProvider = new BufferAudioProvider({
      id: 'shirogane-waterfall',
      url: '/assets/audio/shirogane_waterfall.ogg',
      baseGain: 0.62,
      lowpassHz: 960,
      spatial: {
        refDistance: 9.0,
        maxDistance: 72,
        rolloffFactor: 1.25,
        position: [0, 4.0, -67.0],
      },
      onReady: () => {
        if (this.ctx && this.waterfallGain) {
          this.waterfallGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.35);
          const tid = window.setTimeout(() => {
            this.waterfallSynthStop?.();
            this.waterfallSynthStop = null;
          }, 1400);
          this.cleanupTimers.push(tid);
        }
      },
    });
    this.waterfallProvider.start(ctx, master);

    this.initialized = true;
  }

  /**
   * Subtle mechanical SLR shutter click for Photo Mode capture feedback (respects mute state).
   */
  public triggerShutterSound(): void {
    if (!this.initialized || this.muted || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Two-stage curtain click (mirror up + curtain close 38ms later)
    for (const [offset, freq, peak] of [[0, 2600, 0.16], [0.038, 1850, 0.12]] as const) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = freq;
      bp.Q.value = 1.9;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now + offset);
      env.gain.exponentialRampToValueAtTime(peak, now + offset + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.032);

      src.connect(bp).connect(env).connect(this.masterGain);
      src.start(now + offset, Math.random() * 1.5, 0.04);
    }
  }

  public triggerFootstep(surface: 'stone' | 'bridge', speedNorm: number): void {
    if (!this.initialized || this.muted || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = surface === 'bridge' ? 0.85 : 1.35;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = surface === 'bridge' ? 190 + Math.random() * 40 : 620 + Math.random() * 180;
    filter.Q.value = surface === 'bridge' ? 2.6 : 1.4;

    const env = ctx.createGain();
    const peak = (surface === 'bridge' ? 0.16 : 0.09) * speedNorm;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(Math.max(0.001, peak), now + 0.018);
    env.gain.exponentialRampToValueAtTime(0.0001, now + (surface === 'bridge' ? 0.15 : 0.11));

    src.connect(filter).connect(env).connect(this.masterGain);
    src.start(now, Math.random() * 2.5, 0.2);
  }

  public update(camera: THREE.PerspectiveCamera, snowfallIntensity: number, timeScale: number): void {
    if (!this.initialized || !this.ctx || !this.riverPanner || !this.riverGain || !this.windGain || !this.windFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    const pos = camera.position;

    // Sync Web Audio HRTF Listener to active camera (reusing preallocated vectors)
    const listener = this.ctx.listener;
    const fwd = this.listenerFwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
    const up = this.listenerUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    if (listener.positionX) {
      listener.positionX.setTargetAtTime(pos.x, now, 0.05);
      listener.positionY.setTargetAtTime(pos.y, now, 0.05);
      listener.positionZ.setTargetAtTime(pos.z, now, 0.05);
      listener.forwardX.setTargetAtTime(fwd.x, now, 0.05);
      listener.forwardY.setTargetAtTime(fwd.y, now, 0.05);
      listener.forwardZ.setTargetAtTime(fwd.z, now, 0.05);
      listener.upX.setTargetAtTime(up.x, now, 0.05);
      listener.upY.setTargetAtTime(up.y, now, 0.05);
      listener.upZ.setTargetAtTime(up.z, now, 0.05);
    }

    // Track nearest point along the 110m Ginzan River centerline (X=0, Y=-1.35, Z=clamped camera.z)
    const riverZ = THREE.MathUtils.clamp(pos.z, -55, 40);
    this.riverPanner.positionX.setTargetAtTime(0, now, 0.06);
    this.riverPanner.positionY.setTargetAtTime(-1.35, now, 0.06);
    this.riverPanner.positionZ.setTargetAtTime(riverZ, now, 0.06);
    this.riverProvider?.setPosition(0, -1.35, riverZ, now);

    // Gently hush river & wind when Photo Mode freezes time (0x)
    const timeFactor = timeScale === 0 ? 0.22 : timeScale < 1 ? 0.55 : 1.0;
    if (this.riverProvider?.isReady()) {
      this.riverProvider.setGain(0.45 * timeFactor, now, 0.15);
    } else {
      this.riverGain.gain.setTargetAtTime(0.42 * timeFactor, now, 0.15);
    }

    const windLevel = (0.06 + snowfallIntensity * 0.22) * timeFactor;
    if (this.windProvider?.isReady()) {
      this.windProvider.setGain(windLevel * 1.15, now, 0.2);
      this.windProvider.setFilterFrequency(260 + snowfallIntensity * 340, now);
    } else {
      this.windGain.gain.setTargetAtTime(windLevel, now, 0.2);
      this.windFilter.frequency.setTargetAtTime(160 + snowfallIntensity * 240, now, 0.25);
    }

    if (this.waterfallProvider?.isReady()) {
      this.waterfallProvider.setGain(0.62 * timeFactor, now, 0.18);
    } else if (this.waterfallGain) {
      this.waterfallGain.gain.setTargetAtTime(0.52 * timeFactor, now, 0.18);
    }
  }

  public dispose(): void {
    for (const tid of this.cleanupTimers) window.clearTimeout(tid);
    this.cleanupTimers = [];
    this.riverSynthStop?.();
    this.riverSynthStop = null;
    this.windSynthStop?.();
    this.windSynthStop = null;
    this.waterfallSynthStop?.();
    this.waterfallSynthStop = null;
    this.riverProvider?.stop();
    this.windProvider?.stop();
    this.waterfallProvider?.stop();
    for (const p of this.customProviders) p.stop();
    if (this.ctx) {
      this.ctx.close().catch(() => undefined);
    }
  }
}
