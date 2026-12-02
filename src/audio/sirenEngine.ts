import {
  DEFAULT_MAN_CONFIG,
  type ManPresetConfig,
  type SguSystemId,
} from '../types/sgu';
import hazardWorkletCode from './hazardWorklet.txt?raw';

export type SirenMode =
  | 'standby'
  | 'hilo'
  | 'yelp'
  | 'wail'
  | 'pa'
  | 'radio'
  | 'phaser'
  | 'melody';

// Numeric tone codes matching HazardSynth inside public/hazard-worklet.js (used for Элина & Грач)
const TONE_CODE: Record<SirenMode, number> = {
  standby: 0,
  pa: 0,
  radio: 0,
  wail: 1,
  yelp: 2,
  hilo: 3,
  phaser: 4,
  melody: 5,
};

export type PhraseId =
  | 'obochina'
  | 'vpravo_stop'
  | 'prizhatsa'
  | 'strelyat'
  | 'ostanavlivaemsya';

export type SilverSpeaker = 'hazard' | 'bell' | 'mid';

export interface EngineSnapshot {
  powered: boolean;
  mode: SirenMode;
  altActive: boolean;
  hz: number;
  hornActive: boolean;
  wolfActive: boolean;
  pulsarActive: boolean;
  sounding: boolean;
  loadedCount: number;
  totalCount: number;
  audioState: AudioContextState | 'uninitialized' | 'interrupted';
  sessionType: 'ambient' | 'playback' | 'unsupported';
  micOn: boolean;
  radioName: string | null;
  activePhrase: PhraseId | null;
}

interface MetaEntry {
  loopStart?: number;
  loopEnd?: number;
  track?: number[];
  trackStep?: number;
  hz?: number;
}

interface ModelMetaEntry {
  file: string;
  loopStart?: number;
  loopEnd?: number;
  dur: number;
  baseHz?: number;
  fMin?: number;
  fMax?: number;
  cycle?: number;
  isHilo?: boolean;
}

interface SynthMessage {
  type: string;
  [key: string]: unknown;
}

interface HazardSynthInstance {
  onStat: ((m: SynthMessage) => void) | null;
  message(m: SynthMessage): void;
  render(out: Float32Array): void;
}

interface InlineAssets {
  workletCode?: string;
  meta?: Record<string, MetaEntry>;
  wavBase64?: Record<string, string>;
  phrasesBase64?: Record<string, string>;
}

interface ActiveLoopVoice {
  src: AudioBufferSourceNode;
  gain: GainNode;
  key: string;
  startedAt: number;
  fMin: number;
  fMax: number;
  cycle: number;
  isHilo?: boolean;
}

interface ActiveHornVoice {
  src: AudioBufferSourceNode;
  gain: GainNode;
  startAt: number;
}

const MODEL_KEYS = [
  'hazard/tone_cell',
  'hazard/wail',
  'hazard/yelp',
  'hazard/hilo',
  'hazard/phaser',
  'hazard/horn',
  'hazard/wolf',
  'hazard/switch_click',
  'alpan/tone_cell',
  'alpan/wail',
  'alpan/yelp',
  'alpan/hilo',
  'alpan/phaser',
  'alpan/horn',
  'alpan/wolf',
  'k13/tone_cell',
  'k13/wail',
  'k13/yelp',
  'k13/hilo',
  'k13/pulsar',
  'k13/horn',
  'k13/short',
] as const;

function getInlineAssets(): InlineAssets | undefined {
  return (window as unknown as { __ALPAN_INLINE__?: InlineAssets }).__ALPAN_INLINE__;
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes.buffer;
}

export class SirenAudioEngine {
  private ctx: AudioContext | null = null;
  private workletNode: AudioNode | null = null;
  private sendFn: ((m: SynthMessage, transfer?: Transferable[]) => void) | null = null;

  private toneFilter: BiquadFilterNode | null = null;
  private dryGain: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private delayWet: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private tunnelWet: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private fxGainNode: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserBuf = new Float32Array(1024);
  private clickBuffer: AudioBuffer | null = null;
  private rawWavCache = new Map<string, ArrayBuffer>();
  private metaCache: Record<string, MetaEntry> | null = null;

  // Real-recording assets & 4-layer nodes (Hazard 7007, Hazard Silver, K-13)
  private rawModelCache = new Map<string, ArrayBuffer>();
  private modelMetaCache: Record<string, ModelMetaEntry> | null = null;
  private modelBuffers = new Map<string, AudioBuffer>();
  private silverEqFilter: BiquadFilterNode | null = null;
  private silverPowerGain: GainNode | null = null;
  private cabConvolver: ConvolverNode | null = null;
  private cabWetGain: GainNode | null = null;
  private silentAudioEl: HTMLAudioElement | null = null;
  private micSessionActive = false;
  private layer1DuckGain: GainNode | null = null;
  private layer2Bus: GainNode | null = null;
  private layer3Bus: GainNode | null = null;

  private layer1Voice: ActiveLoopVoice | null = null;
  private layer2PulsarVoice: ActiveLoopVoice | null = null;
  private activeHornVoice: ActiveHornVoice | null = null;
  private activeShortVoice: ActiveHornVoice | null = null;
  private wolfOneShot: AudioBufferSourceNode | null = null;
  private telemetryTimer: number | null = null;

  // Continuous physical MAN capacitor/flywheel engine (zero-hiss PeriodicWave oscillator)
  private manOsc: OscillatorNode | null = null;
  private manGain: GainNode | null = null;
  private manWaves = new Map<string, PeriodicWave>();
  private manToneKey = '';
  private manFreqHz = 515;
  private manDir: 1 | -1 = 1;
  private manEnvLevel = 0;
  private manPressMs = 0;
  private manReleaseMs = 0;
  private manLastTickMs = 0;
  private manRafId: number | null = null;
  private manConfig: ManPresetConfig = {
    ...DEFAULT_MAN_CONFIG,
    steps: [...DEFAULT_MAN_CONFIG.steps],
  };
  private manHoldPulsarTimer: number | null = null;
  private manPulsarEngaged = false;
  private manStepIdx = 0;
  private manStepElapsed = 0;
  private shortChirpStart = 0;
  private shortChirpUntil = 0;

  private radioGate: GainNode | null = null;
  private radioDuckGain: GainNode | null = null;
  private radioBuffer: AudioBuffer | null = null;
  private radioSrc: AudioBufferSourceNode | null = null;
  private radioName: string | null = null;

  private micStream: MediaStream | null = null;
  private micNodes: AudioNode[] = [];
  private micGain: GainNode | null = null;
  private micGate: GainNode | null = null;
  private micAnalyser: AnalyserNode | null = null;

  private startPromise: Promise<void> | null = null;
  private ready = false;
  private loadedCount = 0;
  private readonly totalCount = 20 + MODEL_KEYS.length;

  private powered = false;
  private mode: SirenMode = 'standby';
  private altActive = false;
  private manStyle: 'siren' | 'wolf' = 'siren';
  private manSiren: 'toggle' | 'hold' = 'hold';
  private manHeld = false;
  private pulsarHeld = false;
  private hornHeld = false;
  private pttHeld = false;
  private beepEnabled = true;
  private duckingEnabled = false;

  private volume = 1.0;
  private fxBoost = 1.0;
  private echoLevel = 0;
  private tunnelLevel = 0;
  private toneFreq = 4600;
  private micDb = 18;
  private sessionType: 'ambient' | 'playback' = 'playback';
  private sguSystem: SguSystemId = 'hazard';
  private k13SelectedMode: SirenMode = 'wail';
  private silverSpeaker: SilverSpeaker = 'hazard';
  private silverAnalog = false;
  private silverPower = 72;
  private hazardManSharp = false;
  private lastClickAt = 0;

  private currentHz = 0;
  private currentHorn = false;
  private currentWolf = false;
  private currentSounding = false;

  private phraseBuffers = new Map<PhraseId, AudioBuffer>();
  private phraseSrc: AudioBufferSourceNode | null = null;
  private phraseInput: AudioNode | null = null;
  private phraseToken = 0;
  private activePhrase: PhraseId | null = null;

  private sampleCache: Array<{
    name: string;
    pcm: Float32Array;
    loopStart: number;
    loopEnd?: number;
    track?: number[];
    step?: number;
    hz?: number;
  }> = [];
  private packSampleCache: Array<{
    pack: 'elina' | 'grach' | 'k13';
    name: string;
    pcm: Float32Array;
    loopStart: number;
    loopEnd?: number;
    hz?: number;
  }> = [];
  private wolfCache: Float32Array | null = null;
  private wolfAudioBuf: AudioBuffer | null = null;
  private workletStatSeen = false;
  private hornPressAt = 0;
  private hornReleaseTimer: number | null = null;
  private wantPtt = false;
  private micAuthPromise: Promise<boolean> | null = null;
  public lastMicError = '';

  private onStateChange?: (snap: EngineSnapshot) => void;
  private onTelemetry?: (hz: number, level: number) => void;

  constructor(
    onStateChange?: (snap: EngineSnapshot) => void,
    onTelemetry?: (hz: number, level: number) => void
  ) {
    this.onStateChange = onStateChange;
    this.onTelemetry = onTelemetry;
    this.setupLifecycleListeners();
  }

  private isModelSystem(): boolean {
    return (
      this.sguSystem === 'hazard_silver' ||
      this.sguSystem === 'hazard_alpan' ||
      this.sguSystem === 'k13'
    );
  }

  private setupLifecycleListeners() {
    if (typeof document === 'undefined') return;
    const tryResume = () => {
      if (this.ctx && this.ctx.state !== 'running') {
        this.ctx.resume().catch(() => {});
      }
      this.emit();
    };
    const gestureUnlock = () => {
      if (!this.ctx || this.ctx.state !== 'running') {
        this.unlock();
      }
    };
    window.addEventListener('touchstart', gestureUnlock, { capture: true, passive: true });
    window.addEventListener('touchend', gestureUnlock, { capture: true, passive: true });
    window.addEventListener('pointerdown', gestureUnlock, { capture: true, passive: true });
    window.addEventListener('click', gestureUnlock, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') tryResume();
    });
    window.addEventListener('pageshow', tryResume);
    window.addEventListener('focus', tryResume);
  }

  private syncAudioSession(overrideType?: 'ambient' | 'playback' | 'play-and-record') {
    const target = overrideType ?? (this.micSessionActive ? 'play-and-record' : this.sessionType);
    try {
      const nav = navigator as Navigator & { audioSession?: { type: string } };
      if (nav.audioSession && nav.audioSession.type !== target) {
        nav.audioSession.type = target;
      }
    } catch {
      // Safe fallback when navigator.audioSession is unavailable
    }
  }

  private applyAudioSession(type: 'ambient' | 'playback') {
    this.sessionType = type;
    this.syncAudioSession();
    this.emit();
  }

  public setSessionType(type: 'ambient' | 'playback') {
    this.applyAudioSession(type);
  }

  public getSessionSupport(): 'ambient' | 'playback' | 'unsupported' {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    return nav.audioSession ? this.sessionType : 'unsupported';
  }

  public async prefetchAll(): Promise<void> {
    const modelPromise = Promise.all([
      fetch('sounds/model/meta.json')
        .then(async (r) => {
          if (r.ok) this.modelMetaCache = (await r.json()) as Record<string, ModelMetaEntry>;
        })
        .catch(() => {}),
      ...MODEL_KEYS.map(async (key) => {
        try {
          const r = await fetch(`sounds/model/${key}.wav`);
          if (r.ok) {
            this.rawModelCache.set(key, await r.arrayBuffer());
          }
        } catch {
          // Offline cache handles it
        }
      }),
    ]);

    if (getInlineAssets()?.wavBase64) {
      await modelPromise;
      return;
    }

    const wavNames = [
      'wail',
      'yelp',
      'phaser',
      'horn',
      'tone',
      'wolf',
      'elina/wail',
      'elina/yelp',
      'elina/hilo',
      'elina/horn',
      'elina/tone',
      'grach/wail',
      'grach/yelp',
      'grach/phaser',
      'grach/horn',
      'grach/tone',
      'k13/horn',
      'k13/pulsar',
      'k13/short',
      'k13/tone',
    ] as const;
    const phraseUrls = [
      'sounds/phrases/obochina.mp3',
      'sounds/phrases/vpravo_stop.mp3',
      'sounds/phrases/prizhatsa.mp3',
      'sounds/phrases/strelyat.mp3',
      'sounds/phrases/ostanavlivaemsya.mp3',
    ];
    await Promise.all([
      modelPromise,
      fetch('sounds/meta.json')
        .then(async (r) => {
          if (r.ok) this.metaCache = (await r.json()) as Record<string, MetaEntry>;
        })
        .catch(() => {}),
      ...wavNames.map(async (name) => {
        try {
          const r = await fetch(`sounds/${name}.wav`);
          if (r.ok) {
            this.rawWavCache.set(name, await r.arrayBuffer());
          }
        } catch {
          // Offline cache handles it
        }
      }),
      ...phraseUrls.map(async (u) => {
        try {
          await fetch(u);
        } catch {
          // Offline cache handles it
        }
      }),
    ]);
  }

  private createImpulseResponse(ctx: AudioContext, duration = 1.15, decay = 2.8): AudioBuffer {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * duration);
    const impulse = ctx.createBuffer(2, len, sr);
    for (let c = 0; c < 2; c++) {
      const ch = impulse.getChannelData(c);
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decay);
        ch[i] = (Math.random() * 2 - 1) * env * (i < sr * 0.025 ? 0.55 : 0.9);
      }
    }
    return impulse;
  }

  private volCurve(v: number): number {
    return v <= 0 ? 0 : Math.pow(v, 1.6);
  }

  private kickSilentAudio(): void {
    if (typeof document === 'undefined') return;
    try {
      if (!this.silentAudioEl) {
        const a = document.createElement('audio');
        a.setAttribute('playsinline', '');
        a.setAttribute('webkit-playsinline', '');
        a.preload = 'auto';
        a.src =
          'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
        this.silentAudioEl = a;
      }
      if (this.silentAudioEl.paused) {
        const p = this.silentAudioEl.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {});
        }
      }
    } catch {
      // Ignore silent audio unlock errors
    }
  }

  public unlock(): void {
    try {
      if (this.ctx && (this.ctx.state as string) === 'closed') {
        this.ctx = null;
        this.startPromise = null;
        this.ready = false;
        this.manWaves.clear();
      }
      if (this.ctx && this.ctx.state === 'running') {
        return;
      }
      this.syncAudioSession();
      if (!this.silentAudioEl || this.silentAudioEl.paused) {
        this.kickSilentAudio();
      }
      if (!this.ctx) {
        const AC =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        try {
          this.ctx = new AC({ latencyHint: 'interactive' });
        } catch {
          this.ctx = new AC();
        }
        this.buildGraph();
        this.ctx.onstatechange = () => this.emit();
      }
      if (this.ctx.state !== 'running') {
        this.ctx.resume().catch(() => {});
        const b = this.ctx.createBuffer(1, 1, this.ctx.sampleRate || 44100);
        const s = this.ctx.createBufferSource();
        s.buffer = b;
        s.connect(this.ctx.destination);
        s.start(0);
      }
    } catch {
      // Ignore unlock failures before gesture
    }
  }

  public getAudioBusSync(): { ctx: AudioContext; destination: AudioNode } | null {
    if (!this.ctx || !this.masterGain) {
      this.unlock();
    }
    if (!this.ctx || !this.masterGain) return null;
    if (this.ctx.state !== 'running') {
      this.ctx.resume().catch(() => {});
    }
    return { ctx: this.ctx, destination: this.masterGain };
  }

  private buildGraph() {
    const ctx = this.ctx;
    if (!ctx) return;

    this.toneFilter = ctx.createBiquadFilter();
    this.toneFilter.type = 'lowpass';
    this.toneFilter.frequency.value = this.toneFreq;
    this.toneFilter.Q.value = 0.65;

    // Model multi-layer mixer bus (Hazard 7007, Hazard Silver, K-13)
    this.silverEqFilter = ctx.createBiquadFilter();
    this.silverEqFilter.type = 'peaking';
    this.silverEqFilter.frequency.value = 1400;
    this.silverEqFilter.Q.value = 1.0;
    this.silverEqFilter.gain.value = 0;

    this.silverPowerGain = ctx.createGain();
    this.silverPowerGain.gain.value = 1.0;

    this.layer1DuckGain = ctx.createGain();
    this.layer1DuckGain.gain.value = 1.0;

    this.layer2Bus = ctx.createGain();
    this.layer2Bus.gain.value = 1.0;

    this.layer3Bus = ctx.createGain();
    this.layer3Bus.gain.value = 1.0;

    this.layer1DuckGain.connect(this.silverEqFilter);
    this.layer2Bus.connect(this.silverEqFilter);
    this.layer3Bus.connect(this.silverEqFilter);

    const cabWarmFilter = ctx.createBiquadFilter();
    cabWarmFilter.type = 'lowpass';
    cabWarmFilter.frequency.value = 3300;
    cabWarmFilter.Q.value = 0.55;
    this.silverEqFilter.connect(cabWarmFilter);
    cabWarmFilter.connect(this.silverPowerGain);

    // Keep direct horn/MAN compression-driver punch dry & zero-hiss (cabConvolver wet only for Hazard Alpan)
    const cabDry = ctx.createGain();
    cabDry.gain.value = 0.98;
    this.cabConvolver = ctx.createConvolver();
    this.cabConvolver.buffer = this.createImpulseResponse(ctx, 0.16, 5.0);
    this.cabWetGain = ctx.createGain();
    this.cabWetGain.gain.value = this.sguSystem === 'hazard_alpan' ? 0.04 : 0;
    this.silverPowerGain.connect(cabDry);
    cabDry.connect(this.toneFilter);
    this.silverPowerGain.connect(this.cabConvolver);
    this.cabConvolver.connect(this.cabWetGain);
    this.cabWetGain.connect(this.toneFilter);

    const hornHp = ctx.createBiquadFilter();
    hornHp.type = 'highpass';
    hornHp.frequency.value = 85;
    hornHp.Q.value = 0.7;

    this.dryGain = ctx.createGain();
    this.dryGain.gain.value = 1;

    this.delayNode = ctx.createDelay(1.0);
    this.delayNode.delayTime.value = 0.19;
    this.delayFeedback = ctx.createGain();
    this.delayFeedback.gain.value = 0.35;
    this.delayWet = ctx.createGain();
    this.delayWet.gain.value = this.echoLevel;

    this.convolver = ctx.createConvolver();
    this.convolver.buffer = this.createImpulseResponse(ctx);
    this.tunnelWet = ctx.createGain();
    this.tunnelWet.gain.value = this.tunnelLevel;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.volCurve(this.volume);

    this.fxGainNode = ctx.createGain();
    this.fxGainNode.gain.value = this.fxBoost;

    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -1.5;
    this.limiter.knee.value = 4;
    this.limiter.ratio.value = 16;
    this.limiter.attack.value = 0.002;
    this.limiter.release.value = 0.06;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.3;

    const cLen = Math.max(64, Math.floor(ctx.sampleRate * 0.004));
    const cBuf = ctx.createBuffer(1, cLen, ctx.sampleRate);
    const cData = cBuf.getChannelData(0);
    for (let i = 0; i < cLen; i++) {
      const t = i / ctx.sampleRate;
      const win = Math.sin((Math.PI * i) / (cLen - 1));
      cData[i] = Math.sin(2 * Math.PI * 1900 * t) * Math.exp(-t / 0.0011) * win * 0.055;
    }
    this.clickBuffer = cBuf;

    this.toneFilter.connect(hornHp);

    hornHp.connect(this.dryGain);
    this.dryGain.connect(this.masterGain);

    hornHp.connect(this.delayNode);
    this.delayNode.connect(this.delayFeedback);
    this.delayFeedback.connect(this.delayNode);
    this.delayNode.connect(this.delayWet);
    this.delayWet.connect(this.masterGain);

    hornHp.connect(this.convolver);
    this.convolver.connect(this.tunnelWet);
    this.tunnelWet.connect(this.masterGain);

    this.masterGain.connect(this.fxGainNode);
    this.fxGainNode.connect(this.limiter);
    this.limiter.connect(this.analyser);
    this.analyser.connect(ctx.destination);

    this.radioGate = ctx.createGain();
    this.radioGate.gain.value = 0;
    this.radioDuckGain = ctx.createGain();
    this.radioDuckGain.gain.value = 1;
    this.radioGate.connect(this.radioDuckGain);
    this.radioDuckGain.connect(this.masterGain);

    const phraseHp = ctx.createBiquadFilter();
    phraseHp.type = 'highpass';
    phraseHp.frequency.value = 240;
    const phrasePres = ctx.createBiquadFilter();
    phrasePres.type = 'peaking';
    phrasePres.frequency.value = 2100;
    phrasePres.Q.value = 0.85;
    phrasePres.gain.value = 4;
    const phraseBoost = ctx.createGain();
    phraseBoost.gain.value = 1.15;
    phraseHp.connect(phrasePres);
    phrasePres.connect(phraseBoost);
    phraseBoost.connect(this.masterGain);
    this.phraseInput = phraseHp;

    this.applySilverCharacter();
  }

  private applySilverCharacter() {
    if (!this.ctx || !this.silverEqFilter || !this.silverPowerGain) return;
    const t = this.ctx.currentTime;
    if (this.cabWetGain) {
      this.cabWetGain.gain.setTargetAtTime(this.sguSystem === 'hazard_alpan' ? 0.04 : 0, t, 0.02);
    }
    if (this.sguSystem === 'hazard_silver') {
      const freq =
        this.silverSpeaker === 'bell' ? 1900 : this.silverSpeaker === 'mid' ? 1150 : 1400;
      const gainDb = this.silverSpeaker === 'hazard' ? 0.5 : 4.2;
      this.silverEqFilter.frequency.setTargetAtTime(freq, t, 0.02);
      this.silverEqFilter.gain.setTargetAtTime(gainDb, t, 0.02);
      const pGain = 0.35 + (this.silverPower / 100) * 0.72;
      this.silverPowerGain.gain.setTargetAtTime(pGain, t, 0.025);
    } else {
      this.silverEqFilter.gain.setTargetAtTime(0, t, 0.02);
      this.silverPowerGain.gain.setTargetAtTime(1.0, t, 0.02);
    }
  }

  public async ensureStarted(): Promise<void> {
    this.unlock();
    if (!this.startPromise) {
      this.startPromise = this.initDSP().catch((err) => {
        this.startPromise = null;
        throw err;
      });
    }
    await this.startPromise;
    if (this.ctx && this.ctx.state !== 'running') {
      await this.ctx.resume().catch(() => {});
    }
  }

  private async createScriptProcessorNode(ctx: AudioContext, inline?: InlineAssets): Promise<AudioNode | null> {
    const win = window as unknown as { HazardSynth?: new (sr: number) => HazardSynthInstance };
    const code = inline?.workletCode || hazardWorkletCode;
    if (!win.HazardSynth) {
      if (code) {
        const s = document.createElement('script');
        s.textContent = code;
        document.head.appendChild(s);
      } else {
        await new Promise<void>((res, rej) => {
          const s = document.createElement('script');
          s.src = 'hazard-worklet.js?v=20261202d';
          s.onload = () => res();
          s.onerror = () => rej(new Error('Failed to load hazard-worklet.js'));
          document.head.appendChild(s);
        });
      }
    }
    if (!win.HazardSynth) return null;
    const syn = new win.HazardSynth(ctx.sampleRate);
    syn.onStat = (m) => this.handleStat(m);
    const sp = ctx.createScriptProcessor(256, 0, 1);
    const blk = new Float32Array(128);
    sp.onaudioprocess = (e) => {
      const out = e.outputBuffer.getChannelData(0);
      for (let i = 0; i < out.length; i += 128) {
        syn.render(blk);
        out.set(blk, i);
      }
    };
    this.sendFn = (m) => syn.message(m);
    return sp;
  }

  private replayCachedSamples() {
    if (!this.sendFn) return;
    this.sendFn({ type: 'sgu', id: this.sguSystem });
    for (const item of this.sampleCache) {
      const copy = new Float32Array(item.pcm);
      this.sendFn(
        {
          type: 'sample',
          name: item.name,
          pcm: copy,
          loopStart: item.loopStart,
          loopEnd: item.loopEnd,
          track: item.track,
          step: item.step,
          hz: item.hz,
        },
        [copy.buffer]
      );
    }
    for (const item of this.packSampleCache) {
      const copy = new Float32Array(item.pcm);
      this.sendFn(
        {
          type: 'packSample',
          pack: item.pack,
          name: item.name,
          pcm: copy,
          loopStart: item.loopStart,
          loopEnd: item.loopEnd,
          hz: item.hz,
        },
        [copy.buffer]
      );
    }
    if (this.wolfCache) {
      const wCopy = new Float32Array(this.wolfCache);
      this.sendFn({ type: 'wolfData', pcm: wCopy }, [wCopy.buffer]);
    }
    this.sendFn({
      type: 'silverOpts',
      speaker: this.silverSpeaker,
      analog: this.silverAnalog,
      powerLevel: this.silverPower,
    });
    this.sendFn({ type: 'hazardManMode', sharp: this.hazardManSharp });
    this.pushManMelodyConfigToWorklet();
    this.pushState();
  }

  private async initDSP(): Promise<void> {
    const ctx = this.ctx;
    if (!ctx || !this.toneFilter) return;

    const inline = getInlineAssets();
    let node: AudioNode | null = null;
    let usingWorklet = false;
    this.workletStatSeen = false;

    if (ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
      let blobUrl: string | null = null;
      try {
        const code = inline?.workletCode || hazardWorkletCode;
        if (code) {
          blobUrl = URL.createObjectURL(
            new Blob([code], { type: 'application/javascript' })
          );
          await ctx.audioWorklet.addModule(blobUrl);
        } else {
          await ctx.audioWorklet.addModule('hazard-worklet.js?v=20261202d');
        }
        const wn = new AudioWorkletNode(ctx, 'hazard-synth', {
          numberOfInputs: 0,
          numberOfOutputs: 1,
        });
        wn.port.onmessage = (e) => this.handleStat(e.data as SynthMessage);
        this.sendFn = (m, tr) => wn.port.postMessage(m, tr || []);
        node = wn;
        usingWorklet = true;
      } catch {
        node = null;
      } finally {
        if (blobUrl) URL.revokeObjectURL(blobUrl);
      }
    }

    if (!node) {
      node = await this.createScriptProcessorNode(ctx, inline);
    }

    if (node) {
      node.connect(this.toneFilter);
      this.workletNode = node;
    }

    this.ready = true;
    this.sendFn?.({ type: 'sgu', id: this.sguSystem });
    this.sendFn?.({
      type: 'silverOpts',
      speaker: this.silverSpeaker,
      analog: this.silverAnalog,
      powerLevel: this.silverPower,
    });
    this.sendFn?.({ type: 'hazardManMode', sharp: this.hazardManSharp });
    this.pushManMelodyConfigToWorklet();
    this.pushState();
    if (ctx.state !== 'running') {
      ctx.resume().catch(() => {});
    }
    this.emit();

    // Decode audio clips in the background so interactive taps & wavetable synthesis respond with 0ms delay
    void this.loadAllAudioAssets();

    if (usingWorklet && typeof window !== 'undefined') {
      const verifyWorklet = () => {
        if (this.workletStatSeen || !this.ctx || !this.toneFilter) return;
        if (this.ctx.state !== 'running') {
          window.setTimeout(verifyWorklet, 1400);
          return;
        }
        window.setTimeout(async () => {
          if (this.workletStatSeen || !this.ctx || !this.toneFilter || this.ctx.state !== 'running') return;
          try {
            if (this.workletNode) {
              this.workletNode.disconnect();
            }
            const sp = await this.createScriptProcessorNode(this.ctx, inline);
            if (sp) {
              sp.connect(this.toneFilter);
              this.workletNode = sp;
              this.replayCachedSamples();
            }
          } catch {
            // Ignore fallback errors
          }
        }, 1600);
      };
      window.setTimeout(verifyWorklet, 2400);
    }
  }

  private async loadModelAssets(): Promise<void> {
    if (!this.ctx) return;
    try {
      if (!this.modelMetaCache) {
        const res = await fetch('sounds/model/meta.json');
        if (res.ok) {
          this.modelMetaCache = (await res.json()) as Record<string, ModelMetaEntry>;
        }
      }
    } catch {
      // Fallback gracefully
    }

    await Promise.all(
      MODEL_KEYS.map(async (key) => {
        try {
          let ab = this.rawModelCache.get(key);
          if (!ab) {
            const res = await fetch(`sounds/model/${key}.wav`);
            if (!res.ok) return;
            ab = await res.arrayBuffer();
            this.rawModelCache.set(key, ab);
          }
          if (!this.ctx) return;
          const decoded = await this.ctx.decodeAudioData(ab.slice(0));
          this.modelBuffers.set(key, decoded);
          this.loadedCount++;
          this.emit();
        } catch {
          // Ignore individual fetch errors
        }
      })
    );
  }

  private async loadAllAudioAssets(): Promise<void> {
    if (!this.ctx) return;
    // Load Hazard 7007 & K-13 parametric DSP models with highest priority
    const modelPromise = this.loadModelAssets();

    const inline = getInlineAssets();
    const loadWorkletWavs = async () => {
      if (!this.sendFn) return;
      try {
        const meta = inline?.meta
          ? inline.meta
          : this.metaCache ?? ((await (await fetch('sounds/meta.json')).json()) as Record<string, MetaEntry>);
        const names = ['wail', 'yelp', 'phaser', 'horn', 'tone'] as const;

        await Promise.all(
          names.map(async (name) => {
            try {
              let ab: ArrayBuffer;
              if (inline?.wavBase64?.[name]) {
                ab = base64ToArrayBuffer(inline.wavBase64[name]);
              } else if (this.rawWavCache.has(name)) {
                ab = this.rawWavCache.get(name)!;
              } else {
                const res = await fetch(`sounds/${name}.wav`);
                if (!res.ok) return;
                ab = await res.arrayBuffer();
              }
              const decoded = await this.ctx!.decodeAudioData(ab.slice(0));
              const raw = decoded.getChannelData(0);
              const pcmCache = new Float32Array(raw);
              const pcmTransfer = new Float32Array(raw);
              const m = meta[name] || {};
              this.sampleCache.push({
                name,
                pcm: pcmCache,
                loopStart: m.loopStart || 0,
                loopEnd: m.loopEnd,
                track: m.track,
                step: m.trackStep,
                hz: m.hz,
              });
              this.sendFn?.(
                {
                  type: 'sample',
                  name,
                  pcm: pcmTransfer,
                  loopStart: m.loopStart || 0,
                  loopEnd: m.loopEnd,
                  track: m.track,
                  step: m.trackStep,
                  hz: m.hz,
                },
                [pcmTransfer.buffer]
              );
              this.loadedCount++;
              this.emit();
            } catch {
              // Individual sample fallback
            }
          })
        );

        const loadWolf = async () => {
          try {
            let ab: ArrayBuffer | null = null;
            if (inline?.wavBase64?.wolf) {
              ab = base64ToArrayBuffer(inline.wavBase64.wolf);
            } else if (this.rawWavCache.has('wolf')) {
              ab = this.rawWavCache.get('wolf')!;
            } else {
              const r = await fetch('sounds/wolf.wav');
              if (r.ok) ab = await r.arrayBuffer();
            }
            if (!ab || !this.ctx) return;
            const decoded = await this.ctx.decodeAudioData(ab.slice(0));
            this.wolfAudioBuf = decoded;
            const raw = decoded.getChannelData(0);
            this.wolfCache = new Float32Array(raw);
            const pcm = new Float32Array(raw);
            this.sendFn?.({ type: 'wolfData', pcm }, [pcm.buffer]);
            this.loadedCount++;
            this.emit();
          } catch {
            // Ignore
          }
        };

        const packSpecs: Array<{
          pack: 'elina' | 'grach' | 'k13';
          name: string;
          loopStart: number;
          loopEnd?: number;
          hz?: number;
        }> = [
          { pack: 'elina', name: 'wail', loopStart: 0 },
          { pack: 'elina', name: 'yelp', loopStart: 0 },
          { pack: 'elina', name: 'hilo', loopStart: 0 },
          { pack: 'elina', name: 'horn', loopStart: 0.12, loopEnd: 0.58 },
          { pack: 'elina', name: 'tone', loopStart: 0, hz: 1050.0 },
          { pack: 'grach', name: 'wail', loopStart: 0 },
          { pack: 'grach', name: 'yelp', loopStart: 0 },
          { pack: 'grach', name: 'phaser', loopStart: 0 },
          { pack: 'grach', name: 'horn', loopStart: 0.12, loopEnd: 1.05 },
          { pack: 'grach', name: 'tone', loopStart: 0, hz: 1329.65 },
          { pack: 'k13', name: 'horn', loopStart: 0.02633, loopEnd: 0.06306 },
          { pack: 'k13', name: 'pulsar', loopStart: 0 },
          { pack: 'k13', name: 'short', loopStart: 0 },
          { pack: 'k13', name: 'tone', loopStart: 0.01499, loopEnd: 0.04524, hz: 1388.07 },
        ];

        const loadPacks = Promise.all(
          packSpecs.map(async (spec) => {
            const key = `${spec.pack}/${spec.name}`;
            try {
              let ab: ArrayBuffer | null = null;
              if (inline?.wavBase64?.[key]) {
                ab = base64ToArrayBuffer(inline.wavBase64[key]);
              } else if (this.rawWavCache.has(key)) {
                ab = this.rawWavCache.get(key)!;
              } else {
                const r = await fetch(`sounds/${key}.wav`);
                if (r.ok) ab = await r.arrayBuffer();
              }
              if (!ab || !this.ctx) return;
              const decoded = await this.ctx.decodeAudioData(ab.slice(0));
              const raw = decoded.getChannelData(0);
              const pcmCache = new Float32Array(raw);
              const pcmTransfer = new Float32Array(raw);
              this.packSampleCache.push({
                pack: spec.pack,
                name: spec.name,
                pcm: pcmCache,
                loopStart: spec.loopStart,
                loopEnd: spec.loopEnd,
                hz: spec.hz,
              });
              this.sendFn?.(
                {
                  type: 'packSample',
                  pack: spec.pack,
                  name: spec.name,
                  pcm: pcmTransfer,
                  loopStart: spec.loopStart,
                  loopEnd: spec.loopEnd,
                  hz: spec.hz,
                },
                [pcmTransfer.buffer]
              );
              this.loadedCount++;
              this.emit();
            } catch {
              // Individual pack sample fallback
            }
          })
        );

        await Promise.all([loadWolf(), loadPacks]);
      } catch {
        // Ignore load errors
      }
    };

    await Promise.all([modelPromise, loadWorkletWavs()]);
    this.pushManMelodyConfigToWorklet();
  }

  private handleStat(m: SynthMessage) {
    if (m.type !== 'stat') return;
    this.workletStatSeen = true;
    // Ignore worklet telemetry when Hazard/Silver/K-13 multi-layer Web Audio mixer is active
    if (this.isModelSystem()) return;
    const f = typeof m.f === 'number' ? m.f : 0;
    const horn = Boolean(m.horn);
    const wolf = Boolean(m.wolf);
    const sounding = Boolean(m.sounding);
    this.currentHz = f;
    this.onTelemetry?.(this.powered ? f : 0, this.getMeterLevel());
    if (
      horn !== this.currentHorn ||
      wolf !== this.currentWolf ||
      sounding !== this.currentSounding
    ) {
      this.currentHorn = horn;
      this.currentWolf = wolf;
      this.currentSounding = sounding;
      this.emit();
    }
  }

  // --- Real-Recording Multi-Layer Player (Layer 1 Primary + Layer 2 MAN/PULSAR + Layer 3 HORN/SHORT) ---
  private resolveModelKey(role: 'primary' | 'pulsar' | 'horn'): string | null {
    const pack =
      this.sguSystem === 'k13'
        ? 'k13'
        : this.sguSystem === 'hazard_alpan'
        ? 'alpan'
        : 'hazard';
    if (role === 'horn') return `${pack}/horn`;
    if (role === 'pulsar') return pack === 'k13' ? 'k13/pulsar' : `${pack}/phaser`;
    if (role === 'primary') {
      const m = this.altActive
        ? this.mode === 'hilo'
          ? 'wail'
          : this.mode === 'wail'
          ? 'yelp'
          : this.mode === 'yelp'
          ? 'phaser'
          : this.mode === 'phaser' || this.mode === 'melody'
          ? 'yelp'
          : this.mode
        : this.mode;
      if (m === 'wail') return `${pack}/wail`;
      if (m === 'yelp') return `${pack}/yelp`;
      if (m === 'hilo') return `${pack}/hilo`;
      if (m === 'phaser') return pack === 'k13' ? 'k13/pulsar' : `${pack}/phaser`;
      if (m === 'melody') return `${pack}/wail`;
    }
    return null;
  }

  private getAttackReleaseSec(key: string): { attack: number; release: number } {
    if (key.includes('yelp')) return { attack: 0.012, release: 0.065 };
    if (key.includes('hilo')) return { attack: 0.010, release: 0.060 };
    if (key.includes('phaser') || key.includes('pulsar')) return { attack: 0.010, release: 0.060 };
    return { attack: 0.015, release: 0.085 };
  }

  private startLoopVoice(
    key: string,
    dest: AudioNode,
    gainLevel: number,
    prev: ActiveLoopVoice | null
  ): ActiveLoopVoice | null {
    if (prev && prev.key === key) {
      return prev;
    }
    if (prev) {
      this.stopLoopVoice(prev, 0.025);
    }
    if (!this.ctx) return null;
    const buf = this.modelBuffers.get(key);
    if (!buf) return null;

    const meta = this.modelMetaCache?.[key];
    const loopStart = meta?.loopStart ?? 0;
    const loopEnd = meta?.loopEnd ?? buf.duration;
    const { attack } = this.getAttackReleaseSec(key);

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.loopStart = loopStart;
    src.loopEnd = Math.min(buf.duration, loopEnd);
    if (this.sguSystem === 'hazard_silver' && this.silverAnalog) {
      src.playbackRate.value = 0.994 + Math.random() * 0.012;
    }

    const g = this.ctx.createGain();
    const t = this.ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainLevel, t + attack);

    src.connect(g);
    g.connect(dest);
    src.start(t, loopStart);

    return {
      src,
      gain: g,
      key,
      startedAt: performance.now(),
      fMin: meta?.fMin ?? 640,
      fMax: meta?.fMax ?? 1780,
      cycle: meta?.cycle ?? 1.0,
      isHilo: meta?.isHilo ?? key.includes('hilo'),
    };
  }

  private stopLoopVoice(voice: ActiveLoopVoice | null, releaseOverride?: number): null {
    if (!voice || !this.ctx) return null;
    const { release } = this.getAttackReleaseSec(voice.key);
    const rel = releaseOverride ?? release;
    const t = this.ctx.currentTime;
    try {
      voice.gain.gain.cancelScheduledValues(t);
      voice.gain.gain.setValueAtTime(Math.max(0.0001, voice.gain.gain.value), t);
      voice.gain.gain.exponentialRampToValueAtTime(0.0001, t + rel);
      voice.src.stop(t + rel + 0.02);
    } catch {
      // Ignore already stopped
    }
    return null;
  }

  private clearManHoldPulsarTimer() {
    if (this.manHoldPulsarTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.manHoldPulsarTimer);
      this.manHoldPulsarTimer = null;
    }
  }

  private getManBounds(): { fMin: number; fFloor: number; fMax: number; toneKey: string } {
    const customRange =
      this.manConfig.presetId !== 'standard' ||
      this.manConfig.fMin !== 505 ||
      this.manConfig.fMax !== 1785;

    if (this.sguSystem === 'k13') {
      if (customRange) {
        return {
          fMin: this.manConfig.fMin,
          fFloor: this.manConfig.fMin,
          fMax: this.manConfig.fMax,
          toneKey: 'k13/tone_cell',
        };
      }
      return { fMin: 525, fFloor: 525, fMax: 1360, toneKey: 'k13/tone_cell' };
    }
    const toneKey = this.sguSystem === 'hazard_alpan' ? 'alpan/tone_cell' : 'hazard/tone_cell';
    if (customRange) {
      return {
        fMin: this.manConfig.fMin,
        fFloor: this.manConfig.fMin,
        fMax: this.manConfig.fMax,
        toneKey,
      };
    }
    if (this.sguSystem === 'hazard_alpan') {
      return { fMin: 515, fFloor: 515, fMax: 1580, toneKey };
    }
    return { fMin: 505, fFloor: 505, fMax: 1785, toneKey };
  }

  private getManPeriodicWave(toneKey: string): PeriodicWave | null {
    if (!this.ctx) return null;
    const cached = this.manWaves.get(toneKey);
    if (cached) return cached;

    // Exact measured Fourier harmonics from real SGU hardware cells (0% seam click, 0% hiss)
    const harmonics: Array<[number, number]> =
      toneKey === 'k13/tone_cell'
        ? [
            [1, 0.42],
            [2, 0.024],
            [3, 0.068],
            [4, 0.011],
            [5, 0.010],
            [6, 0.006],
          ]
        : toneKey === 'alpan/tone_cell'
        ? [
            [1, 0.3866],
            [2, 0.0153],
            [3, 0.0718],
            [4, 0.0125],
            [5, 0.0125],
            [6, 0.0108],
            [7, 0.0103],
            [8, 0.0085],
            [9, 0.0078],
          ]
        : [
            [1, 1.000],
            [2, 0.019],
            [3, 0.028],
            [4, 0.003],
            [5, 0.012],
            [6, 0.002],
            [7, 0.003],
          ];

    const maxK = harmonics[harmonics.length - 1][0];
    const real = new Float32Array(maxK + 1);
    const imag = new Float32Array(maxK + 1);
    for (const [k, amp] of harmonics) {
      imag[k] = amp;
    }
    try {
      const wave = this.ctx.createPeriodicWave(real, imag, { disableNormalization: false });
      this.manWaves.set(toneKey, wave);
      return wave;
    } catch {
      return null;
    }
  }

  private stopManVoiceImmediate() {
    if (this.manOsc && this.ctx) {
      try {
        this.manOsc.stop();
        this.manOsc.disconnect();
      } catch {
        // Ignore
      }
    }
    if (this.manGain) {
      try {
        this.manGain.disconnect();
      } catch {
        // Ignore
      }
    }
    this.manOsc = null;
    this.manGain = null;
    this.manEnvLevel = 0;
  }

  private ensureManLoopPlaying(pressEvent: boolean) {
    if (!this.ctx || !this.layer2Bus) return;
    const { fFloor, fMax, toneKey } = this.getManBounds();
    const now = performance.now();

    if (pressEvent) {
      const idleSec = this.manReleaseMs > 0 ? (now - this.manReleaseMs) / 1000 : 99;
      const primaryActive = Boolean(this.layer1Voice && this.isPrimarySirenMode(this.mode));
      const seededHz = primaryActive && this.layer1Voice ? this.estimateVoiceHz(this.layer1Voice) : fFloor;
      const tailFloor = Math.min(315, fFloor * 0.62);
      const coastActive = Boolean(this.manOsc && this.manEnvLevel > 0.02 && this.manFreqHz >= tailFloor);
      if (this.manConfig.presetId !== 'standard' && this.manConfig.steps.length >= 2) {
        if (this.manReleaseMs === 0 || idleSec > 1.8) {
          this.manStepIdx = 0;
          this.manStepElapsed = 0;
          this.manFreqHz = this.manConfig.steps[0];
        } else {
          this.manFreqHz = Math.min(2500, Math.max(300, this.manFreqHz));
        }
      } else if (coastActive) {
        // Rapid re-tap during smooth coast-down: immediately grab current Hz and sweep UP
        this.manFreqHz = Math.min(fMax, Math.max(tailFloor, this.manFreqHz));
        this.manDir = 1;
      } else if (primaryActive && (this.manReleaseMs === 0 || idleSec > 1.4 || this.manFreqHz < fFloor)) {
        // Pick up pitch seamlessly from playing WAIL / YELP / HILO so MAN alters it cleanly
        this.manFreqHz = Math.min(fMax, Math.max(fFloor, seededHz));
        this.manDir = 1;
      } else if (this.manReleaseMs === 0 || idleSec > 2.8 || this.manFreqHz < fFloor) {
        this.manFreqHz = fFloor;
        this.manDir = 1;
      } else {
        // Resume cleanly from current capacitor charge/direction for staccato climbs & descents
        this.manFreqHz = Math.min(fMax, Math.max(fFloor, this.manFreqHz));
      }
      this.manPressMs = now;
    }

    const isSharpMan =
      this.sguSystem === 'hazard_alpan' ||
      this.sguSystem === 'k13' ||
      (this.sguSystem === 'hazard_silver' && this.hazardManSharp);
    const attackSec = isSharpMan ? 0.0038 : this.sguSystem === 'hazard_silver' ? 0.018 : 0.008;
    const peakGain = isSharpMan ? 0.94 : 0.78;

    if (!this.manOsc || !this.manGain || this.manToneKey !== toneKey) {
      this.stopManVoiceImmediate();
      const osc = this.ctx.createOscillator();
      const wave = this.getManPeriodicWave(toneKey);
      if (wave) {
        osc.setPeriodicWave(wave);
      } else {
        osc.type = 'sawtooth';
      }
      const t = this.ctx.currentTime;
      osc.frequency.setValueAtTime(Math.max(220, Math.min(2600, this.manFreqHz)), t);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peakGain, t + attackSec);
      osc.connect(g);
      g.connect(this.layer2Bus);
      osc.start(t);

      this.manOsc = osc;
      this.manGain = g;
      this.manToneKey = toneKey;
      this.manEnvLevel = peakGain;
    } else if (pressEvent) {
      const t = this.ctx.currentTime;
      this.manGain.gain.cancelScheduledValues(t);
      this.manGain.gain.setValueAtTime(Math.max(0.0005, this.manEnvLevel), t);
      this.manGain.gain.linearRampToValueAtTime(peakGain, t + attackSec);
      this.manEnvLevel = peakGain;
    }

    this.manLastTickMs = now;
    this.startManPhysicsLoop();
  }

  private startManPhysicsLoop() {
    if (this.manRafId !== null || typeof window === 'undefined') return;
    const step = (now: number) => {
      if (!this.isModelSystem() || !this.powered) {
        this.manRafId = null;
        this.stopManVoiceImmediate();
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - this.manLastTickMs) / 1000));
      this.manLastTickMs = now;

      const { fMin, fFloor, fMax } = this.getManBounds();
      const manManualActive =
        this.manHeld &&
        !this.pulsarHeld &&
        !this.manPulsarEngaged &&
        this.manStyle !== 'wolf' &&
        !(this.isPrimarySirenMode(this.mode) && this.manSiren === 'toggle');

      const isSharpMan =
        this.sguSystem === 'hazard_alpan' ||
        this.sguSystem === 'k13' ||
        (this.sguSystem === 'hazard_silver' && this.hazardManSharp);

      if (manManualActive) {
        const speed = Math.max(0.5, Math.min(2.5, this.manConfig.speed || 1));
        if (this.manConfig.presetId !== 'standard' && this.manConfig.steps.length >= 2) {
          const steps = this.manConfig.steps;
          if (this.manConfig.transition === 'step') {
            const stepDur = 0.24 / speed;
            this.manStepElapsed += dt;
            while (this.manStepElapsed >= stepDur) {
              this.manStepElapsed -= stepDur;
              this.manStepIdx = (this.manStepIdx + 1) % steps.length;
            }
            this.manFreqHz = steps[this.manStepIdx];
          } else {
            const segDur = 0.34 / speed;
            this.manStepElapsed += dt;
            while (this.manStepElapsed >= segDur) {
              this.manStepElapsed -= segDur;
              this.manStepIdx = (this.manStepIdx + 1) % steps.length;
            }
            const aIdx = this.manStepIdx % steps.length;
            const bIdx = (aIdx + 1) % steps.length;
            const aHz = steps[aIdx];
            const bHz = steps[bIdx];
            const frac = Math.max(0, Math.min(1, this.manStepElapsed / segDur));
            this.manFreqHz = aHz * Math.pow(bHz / aHz, frac);
          }
        } else {
          const tauUp = (isSharpMan ? 0.21 : 0.30) / speed;
          const hiTarget = fMax + Math.max(40, (fMax - fFloor) * 0.16);
          if (this.manDir === 1) {
            this.manFreqHz += (hiTarget - this.manFreqHz) * (1 - Math.exp(-dt / tauUp));
            if (this.manFreqHz >= fMax) {
              this.manFreqHz = fMax;
              this.manDir = -1;
            }
          } else {
            this.manFreqHz *= Math.exp((-dt * speed) / 0.79);
            if (this.manFreqHz <= fFloor) {
              this.manFreqHz = fFloor;
              this.manDir = 1;
            }
          }
        }
        const peakGain = isSharpMan ? 0.94 : 0.78;
        const attackTau = isSharpMan ? 0.0038 : this.sguSystem === 'hazard_silver' ? 0.018 : 0.008;
        this.manEnvLevel = Math.min(peakGain, this.manEnvLevel + (peakGain - this.manEnvLevel) * Math.min(1, dt / attackTau));
      } else {
        const sinceReleaseSec = this.manReleaseMs > 0 ? Math.max(0, (now - this.manReleaseMs) / 1000) : 99;
        const tailFloor = Math.min(315, fFloor * 0.62);
        if (isSharpMan || this.manPulsarEngaged) {
          this.manEnvLevel *= Math.exp(-dt / 0.0055);
          if (this.manEnvLevel < 0.0002) this.manEnvLevel = 0;
          if (!this.manPulsarEngaged && sinceReleaseSec > 1.2 && this.manFreqHz > fFloor) {
            this.manFreqHz = fFloor + (this.manFreqHz - fFloor) * Math.exp(-dt / 0.85);
            if (this.manFreqHz < fFloor + 1) this.manFreqHz = fFloor;
          }
        } else {
          // Video-accurate smooth capacitor coast-down everywhere (Hazard Silver & K-13)
          const primaryActive = Boolean(this.layer1Voice && this.isPrimarySirenMode(this.mode));
          this.manFreqHz *= Math.exp(-dt / 0.79);
          if (this.manFreqHz <= tailFloor + 2) {
            this.manFreqHz = tailFloor;
            this.manEnvLevel = 0;
          } else if (primaryActive) {
            // Smoothly taper off over ~0.35s while WAIL/YELP/HILO swells back in
            this.manEnvLevel *= Math.exp(-dt / 0.24);
          } else if (this.manFreqHz > fFloor) {
            this.manEnvLevel = 0.78;
          } else {
            const frac = Math.max(0, (this.manFreqHz - tailFloor) / Math.max(20, fFloor - tailFloor));
            this.manEnvLevel = 0.78 * Math.pow(frac, 0.75);
          }
          if (this.manEnvLevel < 0.002) this.manEnvLevel = 0;
        }
      }

      if (this.ctx && this.manOsc && this.manGain) {
        const t = this.ctx.currentTime;
        const drift =
          this.sguSystem === 'hazard_silver' && this.silverAnalog
            ? 1 + 0.004 * Math.sin(now * 0.009)
            : 1;
        const freq = Math.max(220, Math.min(2600, this.manFreqHz * drift));
        const freqLag =
          this.manConfig.presetId !== 'standard' && this.manConfig.transition === 'step' ? 0.006 : 0.004;
        this.manOsc.frequency.setTargetAtTime(freq, t, freqLag);
        const gainLag = isSharpMan ? 0.0035 : 0.006;
        this.manGain.gain.setTargetAtTime(Math.max(0.0001, this.manEnvLevel), t, gainLag);

        const sinceReleaseSec = this.manReleaseMs > 0 ? Math.max(0, (now - this.manReleaseMs) / 1000) : 99;
        if (!manManualActive && this.manEnvLevel < 0.002 && (this.manPulsarEngaged || !isSharpMan || sinceReleaseSec > 2.8)) {
          this.stopManVoiceImmediate();
          this.updateModelLayers();
        }
      }

      const sinceReleaseSec = this.manReleaseMs > 0 ? Math.max(0, (now - this.manReleaseMs) / 1000) : 99;
      if (manManualActive || this.manOsc || sinceReleaseSec < 2.9) {
        this.manRafId = window.requestAnimationFrame(step);
      } else {
        this.manFreqHz = fMin;
        this.manDir = 1;
        this.manRafId = null;
      }
    };
    this.manLastTickMs = performance.now();
    this.manRafId = window.requestAnimationFrame(step);
  }

  private triggerModelHornNow() {
    if (!this.ctx || !this.layer3Bus) return;
    const hKey = this.resolveModelKey('horn');
    if (!hKey) return;
    const buf = this.modelBuffers.get(hKey);
    if (!buf) return;
    const meta = this.modelMetaCache?.[hKey];
    const t = this.ctx.currentTime;

    // Cross-fade out any lingering previous horn tail in 10ms for crisp polyphonic rapid-fire taps
    if (this.activeHornVoice) {
      const prev = this.activeHornVoice;
      this.activeHornVoice = null;
      try {
        prev.gain.gain.cancelScheduledValues(t);
        prev.gain.gain.setValueAtTime(Math.max(0.0001, prev.gain.gain.value), t);
        prev.gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
        prev.src.stop(t + 0.018);
      } catch {
        // Ignore
      }
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.loopStart = meta?.loopStart ?? 0;
    src.loopEnd = Math.min(buf.duration, meta?.loopEnd ?? buf.duration);
    if (this.sguSystem === 'hazard_silver' && this.silverAnalog) {
      src.playbackRate.value = 0.995 + Math.random() * 0.01;
    }

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.98, t + 0.004);

    src.connect(g);
    g.connect(this.layer3Bus);
    // Start at offset 0 for the genuine hardware air-horn transient punch!
    src.start(t, 0);

    this.activeHornVoice = { src, gain: g, startAt: t };
  }

  private releaseModelHornNow() {
    const v = this.activeHornVoice;
    this.activeHornVoice = null;
    if (!v || !this.ctx) return;
    const t = this.ctx.currentTime;
    // Ensure tiny 10ms finger flicks still get 42ms crisp body before 95ms speaker tail
    const relStart = Math.max(t, v.startAt + 0.042);
    try {
      v.gain.gain.cancelScheduledValues(t);
      v.gain.gain.setValueAtTime(Math.max(0.0001, v.gain.gain.value), t);
      if (relStart > t + 0.001) {
        v.gain.gain.setValueAtTime(0.98, relStart);
      }
      v.gain.gain.exponentialRampToValueAtTime(0.0001, relStart + 0.095);
      v.src.stop(relStart + 0.115);
    } catch {
      // Ignore
    }
  }

  private stopAllModelVoices(immediate = false) {
    const rel = immediate ? 0.015 : undefined;
    this.layer1Voice = this.stopLoopVoice(this.layer1Voice, rel);
    this.layer2PulsarVoice = this.stopLoopVoice(this.layer2PulsarVoice, rel);
    this.releaseModelHornNow();
    if (this.activeShortVoice && this.ctx) {
      const sv = this.activeShortVoice;
      this.activeShortVoice = null;
      const t = this.ctx.currentTime;
      try {
        sv.gain.gain.cancelScheduledValues(t);
        sv.gain.gain.setValueAtTime(Math.max(0.0001, sv.gain.gain.value), t);
        sv.gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
        sv.src.stop(t + 0.03);
      } catch {
        // Ignore
      }
    }
    if (immediate) {
      this.stopManVoiceImmediate();
      if (this.manRafId !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(this.manRafId);
        this.manRafId = null;
      }
    }
    if (this.wolfOneShot) {
      try {
        this.wolfOneShot.stop();
        this.wolfOneShot.disconnect();
      } catch {
        // Ignore
      }
      this.wolfOneShot = null;
    }
  }

  private estimateVoiceHz(v: ActiveLoopVoice): number {
    if (v.fMin === v.fMax) return v.fMin;
    const elapsed = (performance.now() - v.startedAt) / 1000;
    const ph = (elapsed % v.cycle) / v.cycle;
    if (v.isHilo) return ph < 0.5 ? v.fMax : v.fMin;
    const tri = ph < 0.55 ? ph / 0.55 : 1 - (ph - 0.55) / 0.45;
    return Math.round(v.fMin * Math.pow(v.fMax / v.fMin, Math.max(0, Math.min(1, tri))));
  }

  private updateModelSoundingState() {
    const manAudible = Boolean(this.manOsc && this.manEnvLevel > 0.01);
    const shortAudible = performance.now() < this.shortChirpUntil;
    const activeVoice = this.activeHornVoice || this.layer2PulsarVoice || this.layer1Voice;
    this.currentHorn = this.powered && this.hornHeld;
    this.currentSounding =
      this.powered &&
      Boolean(
        activeVoice ||
          manAudible ||
          shortAudible ||
          this.currentWolf ||
          (this.mode === 'radio' && this.radioBuffer) ||
          (this.pttHeld && this.micStream) ||
          this.activePhrase
      );
    if (this.currentSounding) {
      this.startTelemetryLoop();
    } else {
      this.currentHz = 0;
      this.stopTelemetryLoop();
      this.onTelemetry?.(0, 0);
    }
  }

  private updateModelLayers() {
    if (!this.ctx || !this.layer1DuckGain || !this.layer2Bus || !this.layer3Bus) return;
    if (!this.isModelSystem()) {
      this.stopAllModelVoices(true);
      this.stopTelemetryLoop();
      return;
    }

    // Layer 1: Continuous Primary Mode (WAIL, YELP, HILO, PULSAR)
    const primaryKey =
      this.powered && this.isPrimarySirenMode(this.mode) ? this.resolveModelKey('primary') : null;
    if (primaryKey) {
      this.layer1Voice = this.startLoopVoice(primaryKey, this.layer1DuckGain, 0.92, this.layer1Voice);
    } else {
      this.layer1Voice = this.stopLoopVoice(this.layer1Voice);
    }

    // Layer 2: PULSAR (continuous clip via PULSAR button or ~350ms hold on Hazard Alpan MAN)
    let wolfActive = false;
    if (this.powered && (this.pulsarHeld || this.manPulsarEngaged)) {
      const pKey = this.resolveModelKey('pulsar');
      if (pKey) {
        this.layer2PulsarVoice = this.startLoopVoice(pKey, this.layer2Bus, 0.95, this.layer2PulsarVoice);
      }
    } else {
      this.layer2PulsarVoice = this.stopLoopVoice(this.layer2PulsarVoice);
    }

    if (this.powered && this.manHeld && this.manStyle === 'wolf') {
      wolfActive = true;
    }
    this.currentWolf = this.powered && wolfActive && !!this.wolfOneShot;

    // Duck background WAIL/YELP/HILO cleanly when MAN, PULSAR, or WOLF works over it
    const wolfPlaying = wolfActive || Boolean(this.wolfOneShot);
    const manAudible = Boolean(this.manOsc && this.manEnvLevel > 0.03);
    const manOverlayActive =
      this.powered &&
      ((this.manHeld && !(this.isPrimarySirenMode(this.mode) && this.manSiren === 'toggle')) ||
        manAudible ||
        this.manPulsarEngaged ||
        wolfPlaying);
    const overlayBusy =
      manOverlayActive ||
      this.pulsarHeld ||
      this.hornHeld ||
      (this.pttHeld && !!this.micStream) ||
      this.activePhrase !== null;
    const duckTarget = manOverlayActive ? 0.16 : this.duckingEnabled && overlayBusy ? 0.58 : 1.0;
    const duckTau = manOverlayActive ? 0.014 : 0.045;
    const t = this.ctx.currentTime;
    this.layer1DuckGain.gain.setTargetAtTime(duckTarget, t, duckTau);
    if (this.radioDuckGain) {
      this.radioDuckGain.gain.setTargetAtTime(this.duckingEnabled && overlayBusy ? 0.58 : 1.0, t, 0.014);
    }

    this.updateModelSoundingState();
  }

  private startTelemetryLoop() {
    if (this.telemetryTimer !== null || typeof window === 'undefined') return;
    this.telemetryTimer = window.setInterval(() => {
      if (!this.isModelSystem() || !this.powered) {
        this.stopTelemetryLoop();
        return;
      }
      const now = performance.now();
      let hz = 0;
      if (this.hornHeld) {
        hz = this.sguSystem === 'k13' ? 780 : this.sguSystem === 'hazard_alpan' ? 690 : 870;
      } else if (now < this.shortChirpUntil) {
        const p = Math.min(1, Math.max(0, (now - this.shortChirpStart) / 550));
        const tri = p < 0.36 ? p / 0.36 : 1 - (p - 0.36) / 0.64;
        hz = Math.round(520 + tri * 600);
      } else if (this.manOsc && this.manEnvLevel > 0.02) {
        hz = Math.round(this.manFreqHz);
      } else if (this.layer2PulsarVoice) {
        hz = this.estimateVoiceHz(this.layer2PulsarVoice);
      } else if (this.layer1Voice) {
        hz = this.estimateVoiceHz(this.layer1Voice);
      }
      this.currentHz = hz;
      this.onTelemetry?.(hz, this.getMeterLevel());
      if (this.shortChirpUntil > 0 && now >= this.shortChirpUntil) {
        this.shortChirpUntil = 0;
        this.updateModelSoundingState();
      }
    }, 36);
  }

  private stopTelemetryLoop() {
    if (this.telemetryTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.telemetryTimer);
      this.telemetryTimer = null;
    }
  }

  private playModelSwitchClick() {
    if (!this.beepEnabled || !this.ctx || !this.masterGain) return;
    const buf = this.modelBuffers.get('hazard/switch_click') || this.clickBuffer;
    if (!buf) return;
    const now = performance.now();
    if (now - this.lastClickAt < 70) return;
    this.lastClickAt = now;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = 0.24;
    src.connect(g);
    g.connect(this.masterGain);
    src.start(0);
  }

  public setSguSystem(id: SguSystemId) {
    const prevModel = this.isModelSystem();
    this.sguSystem = id;
    const nextModel = this.isModelSystem();
    this.clearManHoldPulsarTimer();
    this.manPulsarEngaged = false;
    if (prevModel && !nextModel) {
      this.stopAllModelVoices(true);
      this.stopTelemetryLoop();
    } else if (!prevModel && nextModel) {
      this.sendFn?.({
        type: 'state',
        s: { power: false, tone: 0, horn: false, mute: true, man: 'off', manHeld: false },
      });
    }
    this.applySilverCharacter();
    this.sendFn?.({ type: 'sgu', id });
    this.pushState();
  }

  private pushManMelodyConfigToWorklet() {
    if (!this.sendFn) return;
    const isSweep = this.manConfig.presetId === 'standard';
    const stepMs = Math.round(240 / Math.max(0.5, Math.min(2.5, this.manConfig.speed || 1)));
    this.sendFn({
      type: 'melodyConfig',
      fMin: this.manConfig.fMin,
      fMax: this.manConfig.fMax,
      speed: this.manConfig.speed,
      notes: this.manConfig.steps,
      stepMs,
      sharp: this.manConfig.transition === 'step',
      isSweep,
    });
  }

  public setManConfig(cfg: ManPresetConfig) {
    const fMin = Math.round(Math.max(300, Math.min(2200, cfg.fMin || 505)));
    const fMax = Math.round(Math.max(fMin + 40, Math.min(2500, cfg.fMax || 1785)));
    const speed = Math.max(0.5, Math.min(2.5, Number(cfg.speed) || 1));
    const rawSteps = Array.isArray(cfg.steps) ? cfg.steps : [fMin, fMax];
    const cleanSteps = rawSteps
      .map((s) => Math.round(Math.max(300, Math.min(2500, Number(s) || fMin))))
      .slice(0, 8);
    if (cleanSteps.length < 2) {
      cleanSteps.splice(0, cleanSteps.length, fMin, fMax);
    }

    this.manConfig = {
      presetId: cfg.presetId,
      fMin,
      fMax,
      speed,
      steps: cleanSteps,
      transition: cfg.transition === 'step' ? 'step' : 'glide',
    };
    this.manStepIdx = 0;
    this.manStepElapsed = 0;
    this.pushManMelodyConfigToWorklet();

    if (this.manConfig.presetId !== 'standard' && this.manPulsarEngaged) {
      this.clearManHoldPulsarTimer();
      this.manPulsarEngaged = false;
      this.pushState();
      this.emit();
    }
  }

  public setDuckingEnabled(on: boolean) {
    this.duckingEnabled = on;
    this.pushState();
  }

  public setK13SelectedMode(mode: SirenMode) {
    this.k13SelectedMode = mode;
    this.pushState();
  }

  public setSilverSpeaker(speaker: SilverSpeaker) {
    this.silverSpeaker = speaker;
    this.applySilverCharacter();
    this.sendFn?.({ type: 'silverOpts', speaker });
  }

  public setSilverAnalog(analog: boolean) {
    this.silverAnalog = analog;
    this.sendFn?.({ type: 'silverOpts', analog });
  }

  public setSilverPower(powerLevel: number) {
    this.silverPower = Math.max(0, Math.min(100, powerLevel));
    this.applySilverCharacter();
    this.sendFn?.({ type: 'silverOpts', powerLevel: this.silverPower });
  }

  public setHazardManSharp(sharp: boolean) {
    this.hazardManSharp = Boolean(sharp);
    this.sendFn?.({ type: 'hazardManMode', sharp: this.hazardManSharp });
  }

  public async ensureAudioBus(): Promise<{ ctx: AudioContext; destination: AudioNode } | null> {
    await this.ensureStarted();
    if (!this.ctx || !this.masterGain) return null;
    if (this.ctx.state !== 'running') {
      await this.ctx.resume().catch(() => {});
    }
    return { ctx: this.ctx, destination: this.masterGain };
  }

  public async triggerShort(): Promise<void> {
    if (!this.powered) this.powered = true;
    const fireShort = () => {
      const buf = this.modelBuffers.get('k13/short');
      if (buf && this.ctx && this.layer3Bus) {
        const t = this.ctx.currentTime;
        if (this.activeShortVoice) {
          const prev = this.activeShortVoice;
          this.activeShortVoice = null;
          try {
            prev.gain.gain.cancelScheduledValues(t);
            prev.gain.gain.setValueAtTime(Math.max(0.0001, prev.gain.gain.value), t);
            prev.gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.014);
            prev.src.stop(t + 0.02);
          } catch {
            // Ignore
          }
        }
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.92, t + 0.008);
        src.connect(g);
        g.connect(this.layer3Bus);
        const voice: ActiveHornVoice = { src, gain: g, startAt: t };
        this.activeShortVoice = voice;
        src.onended = () => {
          if (this.activeShortVoice === voice) {
            this.activeShortVoice = null;
          }
          try {
            src.disconnect();
            g.disconnect();
          } catch {
            // Ignore
          }
        };
        src.start(t, Math.min(0.009, buf.duration * 0.08));
        const now = performance.now();
        this.shortChirpStart = now;
        this.shortChirpUntil = now + buf.duration * 1000;
        this.updateModelSoundingState();
      }
    };

    if (this.isModelSystem() && this.ctx && this.ctx.state === 'running' && this.modelBuffers.has('k13/short')) {
      fireShort();
      this.pushState();
      this.emit();
      return;
    }

    if (!this.isModelSystem() && this.ready && this.sendFn && this.ctx && this.ctx.state === 'running') {
      this.sendFn({ type: 'short' });
      this.pushState();
      this.emit();
      return;
    }

    this.pushState();
    this.emit();
    await this.ensureStarted();
    if (this.isModelSystem()) {
      fireShort();
      this.pushState();
      this.emit();
      return;
    }
    this.sendFn?.({ type: 'short' });
    this.pushState();
    this.emit();
  }

  public async pressPulsar(): Promise<void> {
    if (!this.powered) this.powered = true;
    this.pulsarHeld = true;
    this.pushState();
    this.emit();
    await this.ensureStarted();
    this.pushState();
    this.emit();
  }

  public releasePulsar(): void {
    if (!this.pulsarHeld) return;
    this.pulsarHeld = false;
    this.pushState();
    this.emit();
  }

  private getEffectiveTone(): number {
    if (!this.powered) return 0;
    if (this.pulsarHeld) {
      return TONE_CODE.phaser;
    }
    if (this.altActive) {
      if (this.mode === 'hilo') return TONE_CODE.wail;
      if (this.mode === 'yelp') return TONE_CODE.phaser;
      if (this.mode === 'wail') return TONE_CODE.yelp;
      if (this.mode === 'phaser') return TONE_CODE.yelp;
      if (this.mode === 'melody') return TONE_CODE.yelp;
    }
    return TONE_CODE[this.mode] || 0;
  }

  private isPrimarySirenMode(m: SirenMode): boolean {
    return m !== 'standby' && m !== 'pa' && m !== 'radio';
  }

  private getManRole(): 'off' | 'manual' | 'pa' | 'wolf' | 'pulsar' {
    if (!this.powered) return 'off';
    if (this.pulsarHeld) return 'pulsar';
    if (this.mode === 'pa') return 'pa';
    if (this.isPrimarySirenMode(this.mode) && this.manSiren === 'toggle') {
      return 'off';
    }
    return this.manStyle === 'wolf' ? 'wolf' : 'manual';
  }

  private pushState() {
    if (this.ready && this.sendFn) {
      if (this.isModelSystem()) {
        // Keep worklet silent when parametric model engine handles Hazard / Silver / K-13
        this.sendFn({
          type: 'state',
          s: {
            power: false,
            tone: 0,
            selectedTone: 1,
            horn: false,
            mute: true,
            man: 'off',
            manHeld: false,
          },
        });
      } else {
        const role = this.getManRole();
        const mute = this.pttHeld && !!this.micStream;
        this.sendFn({
          type: 'state',
          s: {
            power: this.powered,
            tone: this.getEffectiveTone(),
            selectedTone: TONE_CODE[this.k13SelectedMode] || 1,
            horn: this.hornHeld,
            mute,
            man: role === 'wolf' ? 'off' : role,
            manHeld: this.manHeld || this.pulsarHeld,
          },
        });
      }
    }

    if (this.isModelSystem()) {
      this.updateModelLayers();
      const muteMic = this.pttHeld && !!this.micStream;
      if (this.ctx && this.radioGate) {
        // Layer 4 RADIO: NEVER killed when HORN / MAN / PTT is pressed!
        this.ramp(this.radioGate.gain, this.powered && this.mode === 'radio' ? 1 : 0, 0.05);
      }
      if (this.ctx && this.micGate) {
        this.ramp(this.micGate.gain, muteMic ? 1 : 0, 0.01);
      }
      if (this.mode === 'radio' && this.powered) this.ensureRadio();
      else this.stopRadio();
      return;
    }

    const role = this.getManRole();
    const mute = this.pttHeld && !!this.micStream;
    const manSounds = (this.manHeld || this.pulsarHeld) && role !== 'off';
    if (this.ctx && this.radioGate) {
      this.ramp(
        this.radioGate.gain,
        this.powered && this.mode === 'radio' && !mute && !this.hornHeld && !manSounds
          ? 1
          : 0,
        0.06
      );
    }
    if (this.ctx && this.micGate) {
      this.ramp(this.micGate.gain, mute ? 1 : 0, 0.01);
    }
    if (this.mode === 'radio' && this.powered) this.ensureRadio();
    else this.stopRadio();
  }

  private ramp(param: AudioParam, value: number, time = 0.015) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    param.cancelScheduledValues(t);
    param.setValueAtTime(param.value, t);
    param.linearRampToValueAtTime(value, t + time);
  }

  public playClick(strong = false): void {
    if (this.isModelSystem() && this.modelBuffers.has('hazard/switch_click')) {
      this.playModelSwitchClick();
      return;
    }
    if (!this.beepEnabled || !this.ctx || !this.masterGain || !this.clickBuffer) return;
    const now = performance.now();
    if (now - this.lastClickAt < 75) return;
    this.lastClickAt = now;
    const src = this.ctx.createBufferSource();
    src.buffer = this.clickBuffer;
    const g = this.ctx.createGain();
    g.gain.value = strong ? 0.14 : 0.08;
    src.connect(g);
    g.connect(this.masterGain);
    src.start(0);
  }

  public async setPower(on: boolean): Promise<void> {
    this.powered = on;
    this.altActive = false;
    if (!on) {
      if (this.hornReleaseTimer !== null) {
        window.clearTimeout(this.hornReleaseTimer);
        this.hornReleaseTimer = null;
      }
      this.clearManHoldPulsarTimer();
      this.manPulsarEngaged = false;
      this.shortChirpUntil = 0;
      this.hornHeld = false;
      this.manHeld = false;
      this.pulsarHeld = false;
      this.wantPtt = false;
      this.pttHeld = false;
      this.mode = 'standby';
      this.stopPhrase(true);
      this.stopAllModelVoices();
      this.sendFn?.({ type: 'wolfStop' });
    }
    this.emit();
    await this.ensureStarted();
    if (this.powered) {
      this.playClick(false);
    }
    this.pushState();
    this.emit();
  }

  public async setMode(nextMode: SirenMode): Promise<void> {
    if (!this.powered) {
      this.powered = true;
    }
    if (this.mode === nextMode && nextMode !== 'standby') {
      nextMode = 'standby';
    }
    this.mode = nextMode;
    this.altActive = false;
    if (this.ready && this.ctx && this.ctx.state === 'running') {
      this.playClick(false);
      this.pushState();
      this.emit();
      return;
    }
    this.pushState();
    this.emit();
    await this.ensureStarted();
    this.playClick(false);
    this.pushState();
    this.emit();
  }

  private scheduleHoldToPulsarIfApplicable() {
    this.clearManHoldPulsarTimer();
    const shouldAutoPulsar =
      this.sguSystem === 'hazard_alpan' &&
      this.manConfig.presetId === 'standard' &&
      this.manStyle !== 'wolf' &&
      !(this.isPrimarySirenMode(this.mode) && this.manSiren === 'toggle');
    if (!shouldAutoPulsar || typeof window === 'undefined') return;

    this.manHoldPulsarTimer = window.setTimeout(() => {
      this.manHoldPulsarTimer = null;
      if (
        this.manHeld &&
        this.powered &&
        this.sguSystem === 'hazard_alpan' &&
        this.manConfig.presetId === 'standard' &&
        this.manStyle !== 'wolf' &&
        !(this.isPrimarySirenMode(this.mode) && this.manSiren === 'toggle')
      ) {
        this.manPulsarEngaged = true;
        this.manEnvLevel = 0;
        if (this.ctx && this.manGain) {
          const t = this.ctx.currentTime;
          this.manGain.gain.cancelScheduledValues(t);
          this.manGain.gain.setValueAtTime(Math.max(0.0001, this.manGain.gain.value), t);
          this.manGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.015);
        }
        this.pushState();
        this.emit();
      }
    }, 350);
  }

  public async pressMan(): Promise<void> {
    if (!this.powered) this.powered = true;

    const wasHeld = this.manHeld;
    this.manHeld = true;

    if (this.isModelSystem()) {
      if (this.isPrimarySirenMode(this.mode) && this.manSiren === 'toggle') {
        this.altActive = !this.altActive;
        this.pushState();
        this.emit();
        await this.ensureStarted();
        this.pushState();
        this.emit();
        return;
      }
      if (this.manStyle === 'wolf') {
        const wolfKey = this.sguSystem === 'hazard_alpan' ? 'alpan/wolf' : 'hazard/wolf';
        const playWolf = () => {
          const wolfBuf =
            this.modelBuffers.get(wolfKey) ??
            this.modelBuffers.get('hazard/wolf') ??
            this.wolfAudioBuf;
          if (this.manHeld && wolfBuf && this.ctx && this.layer2Bus) {
            if (this.wolfOneShot) {
              try {
                this.wolfOneShot.stop();
              } catch {
                // Ignore
              }
            }
            const s = this.ctx.createBufferSource();
            s.buffer = wolfBuf;
            const g = this.ctx.createGain();
            const t = this.ctx.currentTime;
            g.gain.setValueAtTime(0.001, t);
            g.gain.linearRampToValueAtTime(0.95, t + 0.008);
            s.connect(g);
            g.connect(this.layer2Bus);
            s.onended = () => {
              try {
                g.disconnect();
              } catch {
                // Ignore
              }
              if (this.wolfOneShot === s) {
                this.wolfOneShot = null;
                this.currentWolf = false;
                this.updateModelLayers();
                this.emit();
              }
            };
            this.wolfOneShot = s;
            s.start(t, 0);
          }
        };

        if (
          !wasHeld &&
          this.ctx &&
          this.ctx.state === 'running' &&
          (this.modelBuffers.has(wolfKey) || this.modelBuffers.has('hazard/wolf') || this.wolfAudioBuf)
        ) {
          playWolf();
          this.pushState();
          this.emit();
          return;
        }
        this.pushState();
        this.emit();
        await this.ensureStarted();
        if (!wasHeld) playWolf();
        this.pushState();
        this.emit();
        return;
      }

      if (!wasHeld) {
        this.manPulsarEngaged = false;
        this.scheduleHoldToPulsarIfApplicable();
      }

      // Synchronous instant trigger when engine is warm so rapid taps never drop or lag!
      if (this.ctx && this.ctx.state === 'running') {
        this.ensureManLoopPlaying(!wasHeld);
        this.pushState();
        this.emit();
        return;
      }
      this.pushState();
      this.emit();
      await this.ensureStarted();
      if (this.manHeld) {
        this.ensureManLoopPlaying(!wasHeld);
      }
      this.pushState();
      this.emit();
      return;
    }

    if (this.isPrimarySirenMode(this.mode) && this.manSiren === 'toggle') {
      this.altActive = !this.altActive;
      this.pushState();
      this.emit();
      if (this.ready && this.ctx && this.ctx.state === 'running') {
        return;
      }
      await this.ensureStarted();
      this.pushState();
      this.emit();
      return;
    }

    this.pushState();
    this.emit();
    if (this.ready && this.ctx && this.ctx.state === 'running') {
      const role = this.getManRole();
      if (this.manHeld && role === 'wolf' && !wasHeld && !this.pttHeld) {
        this.sendFn?.({ type: 'wolf' });
      }
      return;
    }
    await this.ensureStarted();
    const role = this.getManRole();
    if (this.manHeld && role === 'wolf' && !wasHeld && !this.pttHeld) {
      this.sendFn?.({ type: 'wolf' });
    }
    this.pushState();
    this.emit();
  }

  public releaseMan(): void {
    if (!this.manHeld) return;
    this.manHeld = false;
    this.clearManHoldPulsarTimer();
    if (this.isModelSystem()) {
      if (this.manPulsarEngaged) {
        this.manPulsarEngaged = false;
        this.manFreqHz = this.getManBounds().fFloor;
        this.manDir = 1;
      }
      this.manReleaseMs = performance.now();
      this.startManPhysicsLoop();
      this.pushState();
      this.emit();
      return;
    }
    if (this.isPrimarySirenMode(this.mode) && this.manSiren === 'hold') {
      this.altActive = false;
    }
    this.pushState();
    this.emit();
  }

  public async pressHorn(): Promise<void> {
    if (!this.powered) this.powered = true;
    if (this.hornReleaseTimer !== null) {
      window.clearTimeout(this.hornReleaseTimer);
      this.hornReleaseTimer = null;
    }
    this.hornPressAt = performance.now();
    this.hornHeld = true;

    if (this.isModelSystem()) {
      const hKey = this.resolveModelKey('horn');
      if (this.ctx && this.ctx.state === 'running' && hKey && this.modelBuffers.has(hKey)) {
        this.triggerModelHornNow();
        this.pushState();
        this.emit();
        return;
      }
      this.pushState();
      this.emit();
      await this.ensureStarted();
      if (this.hornHeld) {
        this.triggerModelHornNow();
      }
      this.pushState();
      this.emit();
      return;
    }

    this.sendFn?.({ type: 'hornTap' });
    this.pushState();
    this.emit();
    if (this.ready && this.ctx && this.ctx.state === 'running') {
      return;
    }
    await this.ensureStarted();
    this.pushState();
    this.emit();
  }

  public releaseHorn(): void {
    if (!this.hornHeld) return;
    if (this.isModelSystem()) {
      this.hornHeld = false;
      this.releaseModelHornNow();
      this.pushState();
      this.emit();
      return;
    }
    const elapsed = performance.now() - this.hornPressAt;
    const minPulseMs = 30;
    if (elapsed < minPulseMs) {
      if (this.hornReleaseTimer !== null) {
        window.clearTimeout(this.hornReleaseTimer);
      }
      this.hornReleaseTimer = window.setTimeout(() => {
        this.hornReleaseTimer = null;
        this.hornHeld = false;
        this.pushState();
        this.emit();
      }, minPulseMs - elapsed);
      return;
    }
    this.hornHeld = false;
    this.pushState();
    this.emit();
  }

  private describeMicError(err: unknown): string {
    const name = (err as { name?: string } | null)?.name || '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
      return 'Доступ к микрофону запрещён — разрешите микрофон в настройках сайта или откройте страницу отдельно.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'Микрофон не найден на этом устройстве.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'Микрофон занят другим приложением.';
    }
    return 'Не удалось включить микрофон — проверьте разрешения браузера.';
  }

  public async authorizeMic(): Promise<boolean> {
    if (this.micStream) {
      const liveTracks = this.micStream.getAudioTracks().filter((t) => t.readyState === 'live');
      if (liveTracks.length > 0) {
        liveTracks.forEach((t) => {
          t.enabled = true;
        });
        return true;
      }
      this.disableMic();
    }
    if (this.micAuthPromise) {
      return this.micAuthPromise;
    }
    this.unlock();
    this.micAuthPromise = (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          this.lastMicError = 'Браузер не поддерживает запись с микрофона в текущем окне.';
          return false;
        }
        // Switch iOS AudioSession to play-and-record BEFORE opening mic so speaker + mic both work
        this.micSessionActive = true;
        this.syncAudioSession('play-and-record');

        // Call getUserMedia IMMEDIATELY while user gesture is still active (never after async WAV loading)
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              channelCount: { ideal: 1 },
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
            video: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        }

        await this.ensureStarted();
        if (!this.ctx || !this.masterGain) {
          stream.getTracks().forEach((t) => t.stop());
          this.micSessionActive = false;
          this.syncAudioSession();
          this.lastMicError = 'Аудиосистема не готова.';
          return false;
        }
        if (this.ctx.state !== 'running') {
          await this.ctx.resume().catch(() => {});
        }
        stream.getAudioTracks().forEach((t) => {
          t.enabled = true;
        });

        this.micStream = stream;
        const src = this.ctx.createMediaStreamSource(stream);
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 240;
        hp.Q.value = 0.85;
        const pres = this.ctx.createBiquadFilter();
        pres.type = 'peaking';
        pres.frequency.value = 2100;
        pres.Q.value = 0.85;
        pres.gain.value = 4.5;
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 3800;
        lp.Q.value = 0.8;

        this.micGain = this.ctx.createGain();
        this.micGain.gain.value = Math.pow(10, Math.min(24, this.micDb) / 20);

        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -24;
        comp.knee.value = 8;
        comp.ratio.value = 8;

        this.micGate = this.ctx.createGain();
        this.micGate.gain.value = 0;

        const out = this.ctx.createGain();
        out.gain.value = 1.15;

        src.connect(hp);
        hp.connect(pres);
        pres.connect(lp);
        lp.connect(this.micGain);
        this.micGain.connect(comp);
        comp.connect(this.micGate);
        this.micGate.connect(out);
        out.connect(this.masterGain);

        this.micAnalyser = this.ctx.createAnalyser();
        this.micAnalyser.fftSize = 256;
        src.connect(this.micAnalyser);
        this.micNodes = [src, hp, pres, lp, this.micGain, comp, this.micGate, out];
        this.lastMicError = '';
        this.emit();
        return true;
      } catch (err) {
        this.micSessionActive = false;
        this.syncAudioSession();
        this.lastMicError = this.describeMicError(err);
        return false;
      } finally {
        this.micAuthPromise = null;
      }
    })();
    return this.micAuthPromise;
  }

  public async startMic(): Promise<boolean> {
    this.unlock();
    if (!this.powered) {
      this.powered = true;
    }
    this.wantPtt = true;
    const ok = await this.authorizeMic();
    if (!ok) {
      this.wantPtt = false;
      this.pttHeld = false;
      this.micSessionActive = false;
      this.syncAudioSession();
      this.pushState();
      this.emit();
      return false;
    }
    if (!this.wantPtt) {
      this.pttHeld = false;
      this.micSessionActive = false;
      this.syncAudioSession();
      this.pushState();
      this.emit();
      return true;
    }
    this.micSessionActive = true;
    this.syncAudioSession('play-and-record');
    if (this.ctx && this.ctx.state !== 'running') {
      await this.ctx.resume().catch(() => {});
    }
    this.pttHeld = true;
    this.pushState();
    this.emit();
    return true;
  }

  public stopMic(): void {
    this.wantPtt = false;
    this.pttHeld = false;
    this.micSessionActive = false;
    this.syncAudioSession();
    this.pushState();
    this.emit();
  }

  public disableMic(): void {
    this.wantPtt = false;
    this.pttHeld = false;
    this.micSessionActive = false;
    this.syncAudioSession();
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
    }
    this.micNodes.forEach((n) => {
      try {
        n.disconnect();
      } catch {
        // Ignore
      }
    });
    this.micStream = null;
    this.micNodes = [];
    this.micGain = null;
    this.micGate = null;
    this.micAnalyser = null;
    this.pushState();
    this.emit();
  }

  public async loadRadioFile(file: File): Promise<void> {
    await this.ensureStarted();
    if (!this.ctx) return;
    const ab = await file.arrayBuffer();
    const buf = await this.ctx.decodeAudioData(ab.slice(0));
    this.stopRadio();
    this.radioBuffer = buf;
    this.radioName = file.name.replace(/\.[^.]+$/, '');
    if (this.mode === 'radio' && this.powered) this.ensureRadio();
    this.emit();
  }

  public clearRadioFile(): void {
    this.stopRadio();
    this.radioBuffer = null;
    this.radioName = null;
    this.emit();
  }

  private ensureRadio() {
    if (this.radioSrc || !this.radioBuffer || !this.ctx || !this.radioGate) return;
    const s = this.ctx.createBufferSource();
    s.buffer = this.radioBuffer;
    s.loop = true;
    s.connect(this.radioGate);
    s.start();
    this.radioSrc = s;
  }

  private stopRadio() {
    if (!this.radioSrc || !this.ctx) return;
    const s = this.radioSrc;
    this.radioSrc = null;
    try {
      s.stop(this.ctx.currentTime + 0.08);
    } catch {
      // Ignore
    }
  }

  private async decodePhrase(id: PhraseId): Promise<AudioBuffer | null> {
    if (!this.ctx) return null;
    const cached = this.phraseBuffers.get(id);
    if (cached) return cached;
    const inline = getInlineAssets();
    let ab: ArrayBuffer | null = null;
    if (inline?.phrasesBase64?.[id]) {
      ab = base64ToArrayBuffer(inline.phrasesBase64[id]);
    } else {
      const res = await fetch(`sounds/phrases/${id}.mp3`);
      if (!res.ok) return null;
      ab = await res.arrayBuffer();
    }
    const decoded = await this.ctx.decodeAudioData(ab.slice(0));
    this.phraseBuffers.set(id, decoded);
    return decoded;
  }

  public async playPhrase(id: PhraseId): Promise<void> {
    if (this.activePhrase === id) {
      this.phraseToken++;
      this.stopPhrase();
      return;
    }
    const token = ++this.phraseToken;
    this.stopPhrase(true);
    if (!this.powered) {
      this.powered = true;
    }
    this.activePhrase = id;
    this.pushState();
    this.emit();

    await this.ensureStarted();
    if (!this.ctx || !this.phraseInput || this.phraseToken !== token) return;

    try {
      const buf = await this.decodePhrase(id);
      if (!buf || this.phraseToken !== token || this.activePhrase !== id || !this.ctx || !this.phraseInput) {
        if (this.phraseToken === token && this.activePhrase === id) {
          this.activePhrase = null;
          this.pushState();
          this.emit();
        }
        return;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.phraseInput);

      src.onended = () => {
        try {
          src.disconnect();
        } catch {
          // Ignore
        }
        if (this.phraseSrc === src) {
          this.phraseSrc = null;
          this.activePhrase = null;
          this.pushState();
          this.emit();
        }
      };

      this.phraseSrc = src;
      src.start();
    } catch {
      if (this.phraseToken === token) {
        this.phraseSrc = null;
        this.activePhrase = null;
        this.pushState();
        this.emit();
      }
    }
  }

  public stopPhrase(silent = false): void {
    if (this.phraseSrc) {
      const s = this.phraseSrc;
      this.phraseSrc = null;
      try {
        s.onended = null;
        s.stop();
        s.disconnect();
      } catch {
        // Ignore
      }
    }
    if (this.activePhrase !== null) {
      this.activePhrase = null;
      if (!silent) {
        this.pushState();
        this.emit();
      }
    }
  }

  public async stopAll(): Promise<void> {
    this.phraseToken++;
    this.mode = 'standby';
    this.altActive = false;
    this.manHeld = false;
    this.pulsarHeld = false;
    this.clearManHoldPulsarTimer();
    this.manPulsarEngaged = false;
    this.shortChirpUntil = 0;
    if (this.hornReleaseTimer !== null) {
      window.clearTimeout(this.hornReleaseTimer);
      this.hornReleaseTimer = null;
    }
    this.hornHeld = false;
    this.wantPtt = false;
    this.pttHeld = false;
    this.stopPhrase(true);
    this.stopAllModelVoices(true);
    this.sendFn?.({ type: 'wolfStop' });
    this.sendFn?.({ type: 'reset' });
    this.pushState();
    this.emit();
    await this.ensureStarted();
    this.pushState();
    this.emit();
  }

  public setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.ctx && this.masterGain) {
      this.ramp(this.masterGain.gain, this.volCurve(this.volume), 0.045);
    }
  }

  public setFxBoost(v: number) {
    this.fxBoost = Math.max(1.0, Math.min(2.5, v));
    if (this.ctx && this.fxGainNode) {
      this.ramp(this.fxGainNode.gain, this.fxBoost, 0.04);
    }
  }

  public setEcho(v: number) {
    this.echoLevel = Math.max(0, Math.min(1.0, v));
    if (this.ctx && this.delayWet) {
      this.ramp(this.delayWet.gain, this.echoLevel, 0.03);
    }
  }

  public setTunnel(v: number) {
    this.tunnelLevel = Math.max(0, Math.min(1.0, v));
    if (this.ctx && this.tunnelWet) {
      this.ramp(this.tunnelWet.gain, this.tunnelLevel, 0.03);
    }
  }

  public setTone(freq: number) {
    this.toneFreq = Math.max(800, Math.min(8000, freq));
    if (this.ctx && this.toneFilter) {
      this.ramp(this.toneFilter.frequency, this.toneFreq, 0.03);
    }
  }

  public setManStyle(style: 'siren' | 'wolf') {
    this.manStyle = style;
    this.pushState();
  }

  public setManSiren(mode: 'toggle' | 'hold') {
    this.manSiren = mode;
    if (mode === 'hold' && !this.manHeld) {
      this.altActive = false;
      this.pushState();
      this.emit();
    }
  }

  public setMicDb(db: number) {
    this.micDb = db;
    if (this.micGain && this.ctx) {
      this.ramp(this.micGain.gain, Math.pow(10, db / 20), 0.04);
    }
  }

  public setBeepEnabled(on: boolean) {
    this.beepEnabled = on;
  }

  public getMeterLevel(): number {
    if (!this.analyser || !this.powered) return 0;
    this.analyser.getFloatTimeDomainData(this.analyserBuf);
    let sum = 0;
    for (let i = 0; i < this.analyserBuf.length; i += 4) {
      sum += this.analyserBuf[i] * this.analyserBuf[i];
    }
    const rms = Math.sqrt(sum / (this.analyserBuf.length / 4));
    return Math.min(10, Math.round(rms * 14));
  }

  public getSnapshot(): EngineSnapshot {
    return {
      powered: this.powered,
      mode: this.mode,
      altActive: this.altActive,
      hz: this.powered ? this.currentHz : 0,
      hornActive: this.currentHorn,
      wolfActive: this.currentWolf,
      pulsarActive: this.powered && (this.pulsarHeld || this.manPulsarEngaged),
      sounding: this.powered && this.currentSounding,
      loadedCount: this.loadedCount,
      totalCount: this.totalCount,
      audioState: this.ctx ? (this.ctx.state as EngineSnapshot['audioState']) : 'uninitialized',
      sessionType: this.getSessionSupport(),
      micOn: !!this.micStream,
      radioName: this.radioName,
      activePhrase: this.activePhrase,
    };
  }

  private emit() {
    this.onStateChange?.(this.getSnapshot());
  }
}
