import { getAuthHeaders } from '../lib/authMemory';
import type { SirenAudioEngine } from './sirenEngine';

export type PnevmaSoundId =
  | 'drop_all'
  | 'drop_front'
  | 'drop_rear'
  | 'drop_fl'
  | 'drop_fr'
  | 'drop_rl'
  | 'drop_rr'
  | 'preset_park'
  | 'lift_all'
  | 'lift_front'
  | 'lift_rear'
  | 'lift_fl'
  | 'lift_fr'
  | 'lift_rl'
  | 'lift_rr'
  | 'preset_ride'
  | 'valve_click';

const SOUND_FILES: Record<PnevmaSoundId, string> = {
  drop_all: 'sounds/pnevma/drop_all.wav',
  drop_front: 'sounds/pnevma/drop_front.wav',
  drop_rear: 'sounds/pnevma/drop_rear.wav',
  drop_fl: 'sounds/pnevma/drop_fl.wav',
  drop_fr: 'sounds/pnevma/drop_fr.wav',
  drop_rl: 'sounds/pnevma/drop_rl.wav',
  drop_rr: 'sounds/pnevma/drop_rr.wav',
  preset_park: 'sounds/pnevma/preset_park.wav',
  lift_all: 'sounds/pnevma/lift_all.wav',
  lift_front: 'sounds/pnevma/lift_front.wav',
  lift_rear: 'sounds/pnevma/lift_rear.wav',
  lift_fl: 'sounds/pnevma/lift_fl.wav',
  lift_fr: 'sounds/pnevma/lift_fr.wav',
  lift_rl: 'sounds/pnevma/lift_rl.wav',
  lift_rr: 'sounds/pnevma/lift_rr.wav',
  preset_ride: 'sounds/pnevma/preset_ride.wav',
  valve_click: 'sounds/pnevma/valve_click.wav',
};

interface ActiveVoice {
  id: string;
  src: AudioBufferSourceNode;
  gain: GainNode;
  ctx: AudioContext;
  startedAtMs: number;
  fadeTimer: number | null;
}

export class PnevmaAudioController {
  private rawCache = new Map<PnevmaSoundId, ArrayBuffer>();
  private decodedCache = new Map<PnevmaSoundId, AudioBuffer>();
  private fallbackCtx: AudioContext | null = null;
  private activeVoices = new Map<string, ActiveVoice>();
  private preloadPromise: Promise<void> | null = null;

  public async prefetch(): Promise<void> {
    if (this.preloadPromise) return this.preloadPromise;
    this.preloadPromise = Promise.all(
      (Object.keys(SOUND_FILES) as PnevmaSoundId[]).map(async (id) => {
        if (this.rawCache.has(id)) return;
        try {
          const res = await fetch(SOUND_FILES[id], { headers: getAuthHeaders() });
          if (res.ok) {
            this.rawCache.set(id, await res.arrayBuffer());
          }
        } catch {
          // Handled cleanly by service worker cache or retry on demand
        }
      })
    ).then(() => {});
    return this.preloadPromise;
  }

  private getBus(engine: SirenAudioEngine | null): { ctx: AudioContext; destination: AudioNode } | null {
    if (engine) {
      engine.unlock();
      const bus = engine.getAudioBusSync();
      if (bus) return bus;
    }
    if (typeof window === 'undefined') return null;
    if (!this.fallbackCtx || (this.fallbackCtx.state as string) === 'closed') {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      try {
        this.fallbackCtx = new AC({ latencyHint: 'interactive' });
      } catch {
        this.fallbackCtx = new AC();
      }
    }
    if (this.fallbackCtx.state !== 'running') {
      this.fallbackCtx.resume().catch(() => {});
    }
    return { ctx: this.fallbackCtx, destination: this.fallbackCtx.destination };
  }

  private async ensureBuffer(id: PnevmaSoundId, ctx: AudioContext): Promise<AudioBuffer | null> {
    const existing = this.decodedCache.get(id);
    if (existing) return existing;

    let raw = this.rawCache.get(id);
    if (!raw) {
      try {
        const res = await fetch(SOUND_FILES[id], { headers: getAuthHeaders() });
        if (!res.ok) return null;
        raw = await res.arrayBuffer();
        this.rawCache.set(id, raw);
      } catch {
        return null;
      }
    }

    try {
      const decoded = await ctx.decodeAudioData(raw.slice(0));
      this.decodedCache.set(id, decoded);
      return decoded;
    } catch {
      return null;
    }
  }

  private triggerPneumaticTransient(
    ctx: AudioContext,
    destination: AudioNode,
    kind: 'drop' | 'lift' | 'park' | 'valve'
  ): void {
    try {
      const now = ctx.currentTime;
      const thumpDur = kind === 'valve' ? 0.028 : 0.085;
      const thumpOsc = ctx.createOscillator();
      const thumpGain = ctx.createGain();
      thumpOsc.type = 'triangle';
      const startFreq = kind === 'drop' || kind === 'park' ? 145 : kind === 'lift' ? 98 : 420;
      const endFreq = kind === 'drop' || kind === 'park' ? 46 : kind === 'lift' ? 56 : 160;
      thumpOsc.frequency.setValueAtTime(startFreq, now);
      thumpOsc.frequency.exponentialRampToValueAtTime(endFreq, now + thumpDur);
      thumpGain.gain.setValueAtTime(kind === 'valve' ? 0.14 : 0.24, now);
      thumpGain.gain.exponentialRampToValueAtTime(0.001, now + thumpDur);
      thumpOsc.connect(thumpGain);
      thumpGain.connect(destination);
      thumpOsc.start(now);
      thumpOsc.stop(now + thumpDur + 0.01);
    } catch {
      // Ignore transient synthesis error
    }
  }

  public stopButton(buttonKey: string, softFadeSec = 0.2): void {
    const v = this.activeVoices.get(buttonKey);
    if (!v) return;
    if (v.fadeTimer !== null) {
      window.clearTimeout(v.fadeTimer);
    }
    try {
      const now = v.ctx.currentTime;
      v.gain.gain.cancelScheduledValues(now);
      v.gain.gain.setValueAtTime(Math.max(0.0001, v.gain.gain.value), now);
      v.gain.gain.exponentialRampToValueAtTime(0.0001, now + softFadeSec);
      v.src.stop(now + softFadeSec + 0.03);
    } catch {
      // Ignore already stopped nodes
    }
    this.activeVoices.delete(buttonKey);
  }

  public stopAll(): void {
    for (const key of Array.from(this.activeVoices.keys())) {
      this.stopButton(key, 0.14);
    }
  }

  public async triggerSound(
    buttonKey: string,
    soundId: PnevmaSoundId,
    engine: SirenAudioEngine | null,
    options?: {
      playbackRate?: number;
      gain?: number;
      stopOppositeKeys?: string[];
    }
  ): Promise<void> {
    const bus = this.getBus(engine);
    if (!bus) return;
    const { ctx, destination } = bus;

    if (options?.stopOppositeKeys) {
      for (const k of options.stopOppositeKeys) {
        this.stopButton(k, 0.16);
      }
    }
    this.stopButton(buttonKey, 0.08);

    const kind = soundId.startsWith('drop')
      ? 'drop'
      : soundId.startsWith('lift')
      ? 'lift'
      : soundId.startsWith('preset')
      ? 'park'
      : 'valve';

    const buffer = await this.ensureBuffer(soundId, ctx);
    if (!buffer) return;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = options?.playbackRate ?? 1.0;

    // Warm pneumatic air-valve EQ (removes thin buzz, boosts deep pressure & crisp air hiss)
    const lowBody = ctx.createBiquadFilter();
    lowBody.type = 'lowshelf';
    lowBody.frequency.value = 180;
    lowBody.gain.value = 4.5;

    const airBand = ctx.createBiquadFilter();
    airBand.type = 'bandpass';
    airBand.frequency.value = kind === 'drop' || kind === 'park' ? 2400 : 1400;
    airBand.Q.value = 0.45;

    const airMix = ctx.createGain();
    airMix.gain.value = 0.35;

    const dryFilter = ctx.createBiquadFilter();
    dryFilter.type = 'lowpass';
    dryFilter.frequency.value = 6800;

    const gain = ctx.createGain();
    const targetGain = options?.gain ?? 1.12;
    gain.gain.setValueAtTime(targetGain, ctx.currentTime);

    src.connect(lowBody);
    lowBody.connect(dryFilter);
    dryFilter.connect(gain);
    lowBody.connect(airBand);
    airBand.connect(airMix);
    airMix.connect(gain);
    gain.connect(destination);

    this.triggerPneumaticTransient(ctx, destination, kind);

    const voice: ActiveVoice = {
      id: buttonKey,
      src,
      gain,
      ctx,
      startedAtMs: performance.now(),
      fadeTimer: null,
    };

    src.onended = () => {
      const cur = this.activeVoices.get(buttonKey);
      if (cur && cur.src === src) {
        this.activeVoices.delete(buttonKey);
      }
      try {
        lowBody.disconnect();
        dryFilter.disconnect();
        airBand.disconnect();
        airMix.disconnect();
        gain.disconnect();
      } catch {
        // Ignore cleanup errors
      }
    };

    this.activeVoices.set(buttonKey, voice);
    src.start(0);
  }

  public releaseButton(buttonKey: string, engine: SirenAudioEngine | null, clickOnRelease = true): void {
    const v = this.activeVoices.get(buttonKey);
    if (!v) return;
    const heldMs = performance.now() - v.startedAtMs;
    if (heldMs >= 520) {
      this.stopButton(buttonKey, 0.22);
      if (clickOnRelease) {
        void this.triggerSound(`${buttonKey}_rel`, 'valve_click', engine, { gain: 0.46, playbackRate: 0.94 });
      }
    }
  }
}
