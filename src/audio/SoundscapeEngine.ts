import * as THREE from 'three';

export type BgmTrackId = 'hanadoki' | 'snowyDay4';

export interface BgmTrackMeta {
  readonly id: BgmTrackId;
  readonly url: string;
  readonly baseGain: number;
}

export const BGM_TRACKS: readonly BgmTrackMeta[] = [
  { id: 'hanadoki', url: '/assets/audio/bgm_hanadoki.mp3', baseGain: 0.72 },
  { id: 'snowyDay4', url: '/assets/audio/bgm_snowy_day4.mp3', baseGain: 0.75 },
] as const;

interface ActivePlayback {
  id: BgmTrackId;
  source: AudioBufferSourceNode;
  gainNode: GainNode;
}

/**
 * Winter Night BGM Engine (Web Audio API):
 * - Lazily fetches and caches cross-platform MP3 loops only when user unmutes
 * - Smooth fade-in/out and track crossfades
 * - Automatic background-tab pause/resume via visibilitychange
 * - Keeps subtle SLR mechanical shutter click in Photo Mode
 */
export class SoundscapeEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private shutterNoiseBuffer: AudioBuffer | null = null;

  private muted = true;
  private volume = 0.65;
  private currentTrack: BgmTrackId = 'hanadoki';
  private initialized = false;
  private playGeneration = 0;

  private readonly bufferCache = new Map<BgmTrackId, AudioBuffer>();
  private readonly inflightLoads = new Map<BgmTrackId, Promise<AudioBuffer | null>>();
  private activePlayback: ActivePlayback | null = null;
  private fadingOutPlaybacks = new Set<ActivePlayback>();
  private cleanupTimers: number[] = [];
  private muteSuspendTimer: number | null = null;
  private visibilitySuspendTimer: number | null = null;
  private visibilityBound = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public getVolume(): number {
    return this.volume;
  }

  public getTrack(): BgmTrackId {
    return this.currentTrack;
  }

  public async toggleMute(): Promise<boolean> {
    this.ensureContext();
    const ctx = this.ctx;
    if (!ctx) return this.muted;

    this.clearMuteSuspendTimer();
    this.clearVisibilitySuspendTimer();

    const nextMuted = !this.muted;
    this.muted = nextMuted;

    if (!nextMuted) {
      // Unlock audio inside the synchronous user-gesture call stack before awaiting fetch/decode
      const resumePromise = ctx.state === 'suspended' ? ctx.resume() : Promise.resolve();
      await resumePromise;
      if (this.muted) return this.muted;

      this.applyMasterGain(this.volume, 0.35);
      const gen = ++this.playGeneration;
      await this.playTrack(this.currentTrack, 1.0, gen);
      return this.muted;
    }

    // Fade out gently before suspending context
    this.playGeneration++;
    this.applyMasterGain(0, 0.08);
    this.muteSuspendTimer = window.setTimeout(() => {
      this.muteSuspendTimer = null;
      if (this.muted && this.ctx && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => undefined);
      }
    }, 320);
    return this.muted;
  }

  public async selectTrack(id: BgmTrackId): Promise<void> {
    if (!BGM_TRACKS.some((t) => t.id === id)) return;
    if (this.currentTrack === id) {
      if (!this.muted && this.activePlayback?.id === id) return;
      if (this.muted) return;
    }

    this.currentTrack = id;
    if (this.muted) {
      // Keep strict lazy loading: defer network fetch until user actually unmutes
      return;
    }

    this.ensureContext();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended' && !document.hidden) {
      await this.ctx.resume();
    }
    if (this.muted) return;

    const gen = ++this.playGeneration;
    await this.playTrack(id, 0.55, gen);
  }

  public setVolume(v: number): void {
    this.volume = THREE.MathUtils.clamp(v, 0, 1);
    if (!this.ctx || !this.masterGain || this.muted || document.hidden) return;
    this.applyMasterGain(this.volume, 0.12);
  }

  /**
   * Subtle mechanical SLR shutter click for Photo Mode capture feedback (respects mute state).
   */
  public triggerShutterSound(): void {
    if (!this.initialized || this.muted || !this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    if (!this.shutterNoiseBuffer) {
      this.shutterNoiseBuffer = this.createShutterNoiseBuffer(ctx);
    }
    const now = ctx.currentTime;

    for (const [offset, freq, peak] of [
      [0, 2600, 0.14],
      [0.038, 1850, 0.1],
    ] as const) {
      const src = ctx.createBufferSource();
      src.buffer = this.shutterNoiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = freq;
      bp.Q.value = 1.9;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now + offset);
      env.gain.exponentialRampToValueAtTime(peak, now + offset + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.032);

      src.connect(bp).connect(env).connect(this.masterGain);
      src.start(now + offset, Math.random() * 0.03, 0.04);
    }
  }

  public dispose(): void {
    this.playGeneration++;
    this.muted = true;
    this.clearMuteSuspendTimer();
    this.clearVisibilitySuspendTimer();
    for (const tid of this.cleanupTimers) window.clearTimeout(tid);
    this.cleanupTimers = [];

    if (this.visibilityBound && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
      this.visibilityBound = false;
    }

    if (this.activePlayback) {
      this.stopPlaybackNode(this.activePlayback);
      this.activePlayback = null;
    }
    for (const pb of this.fadingOutPlaybacks) {
      this.stopPlaybackNode(pb);
    }
    this.fadingOutPlaybacks.clear();
    this.bufferCache.clear();
    this.inflightLoads.clear();
    this.shutterNoiseBuffer = null;

    if (this.ctx) {
      this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
    this.masterGain = null;
    this.initialized = false;
  }

  private ensureContext(): void {
    if (this.initialized) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    this.masterGain = master;

    if (!this.visibilityBound && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
      this.visibilityBound = true;
    }

    this.initialized = true;
  }

  private readonly onVisibilityChange = (): void => {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;

    if (document.hidden) {
      this.clearVisibilitySuspendTimer();
      this.applyMasterGain(0, 0.08);
      this.visibilitySuspendTimer = window.setTimeout(() => {
        this.visibilitySuspendTimer = null;
        if (document.hidden && this.ctx && this.ctx.state === 'running') {
          this.ctx.suspend().catch(() => undefined);
        }
      }, 250);
      return;
    }

    this.clearVisibilitySuspendTimer();
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => undefined);
    }
    this.applyMasterGain(this.volume, 0.25);
  };

  private async playTrack(id: BgmTrackId, fadeSeconds: number, gen: number): Promise<void> {
    const ctx = this.ctx;
    const masterGain = this.masterGain;
    if (!ctx || !masterGain) return;

    const meta = BGM_TRACKS.find((t) => t.id === id);
    if (!meta) return;

    // If this track is already active, just ensure target gain is restored
    if (this.activePlayback?.id === id) {
      const now = ctx.currentTime;
      this.activePlayback.gainNode.gain.setTargetAtTime(meta.baseGain, now, Math.max(0.05, fadeSeconds / 3));
      return;
    }

    const buffer = await this.loadTrackBuffer(meta, ctx);
    if (!buffer || this.muted || gen !== this.playGeneration || !this.ctx || !this.masterGain) {
      return;
    }

    const now = this.ctx.currentTime;
    const previous = this.activePlayback;
    if (previous) {
      this.activePlayback = null;
      this.fadeOutAndStop(previous, fadeSeconds);
    }

    const gainNode = this.ctx.createGain();
    gainNode.gain.setValueAtTime(0.0001, now);
    gainNode.gain.setTargetAtTime(meta.baseGain, now, Math.max(0.08, fadeSeconds / 3));

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gainNode).connect(this.masterGain);
    source.start(now);

    this.activePlayback = { id, source, gainNode };
  }

  private async loadTrackBuffer(meta: BgmTrackMeta, ctx: AudioContext): Promise<AudioBuffer | null> {
    const cached = this.bufferCache.get(meta.id);
    if (cached) return cached;

    const inflight = this.inflightLoads.get(meta.id);
    if (inflight) return inflight;

    const loadPromise = (async (): Promise<AudioBuffer | null> => {
      try {
        const res = await fetch(meta.url);
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr);
        this.bufferCache.set(meta.id, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.inflightLoads.delete(meta.id);
      }
    })();

    this.inflightLoads.set(meta.id, loadPromise);
    return loadPromise;
  }

  private fadeOutAndStop(playback: ActivePlayback, fadeSeconds: number): void {
    const ctx = this.ctx;
    if (!ctx) {
      this.stopPlaybackNode(playback);
      return;
    }

    this.fadingOutPlaybacks.add(playback);
    const now = ctx.currentTime;
    playback.gainNode.gain.cancelScheduledValues(now);
    playback.gainNode.gain.setValueAtTime(Math.max(0.0001, playback.gainNode.gain.value), now);
    playback.gainNode.gain.setTargetAtTime(0.0001, now, Math.max(0.05, fadeSeconds / 3.5));

    const stopDelayMs = Math.round(fadeSeconds * 1000) + 120;
    const tid = window.setTimeout(() => {
      this.cleanupTimers = this.cleanupTimers.filter((t) => t !== tid);
      this.fadingOutPlaybacks.delete(playback);
      this.stopPlaybackNode(playback);
    }, stopDelayMs);
    this.cleanupTimers.push(tid);
  }

  private stopPlaybackNode(playback: ActivePlayback): void {
    try {
      playback.source.stop();
    } catch {
      // Already stopped
    }
    playback.source.disconnect();
    playback.gainNode.disconnect();
  }

  private applyMasterGain(target: number, timeConstant: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(target, now, timeConstant);
  }

  private createShutterNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = Math.max(1, Math.floor(ctx.sampleRate * 0.08));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.25;
    }
    return buf;
  }

  private clearMuteSuspendTimer(): void {
    if (this.muteSuspendTimer !== null) {
      window.clearTimeout(this.muteSuspendTimer);
      this.muteSuspendTimer = null;
    }
  }

  private clearVisibilitySuspendTimer(): void {
    if (this.visibilitySuspendTimer !== null) {
      window.clearTimeout(this.visibilitySuspendTimer);
      this.visibilitySuspendTimer = null;
    }
  }
}
