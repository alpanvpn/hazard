import {
  DEFAULT_MAN_CONFIG,
  type ManPresetConfig,
  type SguSystemId,
} from '../types/sgu';
import { getAuthHeaders } from '../lib/authMemory';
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
  wavBase64?: Record<string, string>;
  phrasesBase64?: Record<string, string>;
}

const PHRASE_IDS: PhraseId[] = [
  'obochina',
  'vpravo_stop',
  'prizhatsa',
  'strelyat',
  'ostanavlivaemsya',
];

const HORN_CLEAN_META: Record<SguSystemId, { key: string; loopStart: number }> = {
  hazard: { key: 'clean/hazard_horn', loopStart: 0.092812 },
  hazard_alpan: { key: 'clean/alpan_horn', loopStart: 0.172222 },
  elina: { key: 'clean/elina_horn', loopStart: 0.074082 },
  grach: { key: 'clean/grach_horn', loopStart: 0.03127 },
};

const HORN_SGU_IDS: SguSystemId[] = ['hazard', 'hazard_alpan', 'elina', 'grach'];

const SIREN_CLEAN_KEYS: Record<string, string> = {
  'hazard:wail': 'clean/hazard_wail',
  'hazard:yelp': 'clean/hazard_yelp',
  'hazard:hilo': 'clean/hazard_hilo',
  'elina:wail': 'clean/elina_wail',
  'elina:yelp': 'clean/elina_yelp',
  'elina:hilo': 'clean/elina_hilo',
  'elina:phaser': 'clean/elina_phaser',
  'grach:wail': 'clean/grach_wail',
  'grach:yelp': 'clean/grach_yelp',
  'grach:phaser': 'clean/grach_phaser',
};

const SIREN_CLEAN_LIST = Array.from(new Set(Object.values(SIREN_CLEAN_KEYS)));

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

function makeHornCurve(drive: number, asym = 0.06): Float32Array<ArrayBuffer> {
  const n = 1024;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    if (drive <= 0.05) {
      curve[i] = x;
    } else {
      const k = 1 + drive * 2.2;
      curve[i] = Math.tanh((x + asym * x * x) * k) / Math.tanh(k);
    }
  }
  return curve;
}

export class SirenAudioEngine {
  private ctx: AudioContext | null = null;
  private workletNode: AudioNode | null = null;
  private sendFn: ((m: SynthMessage, transfer?: Transferable[]) => void) | null = null;

  private toneFilter: BiquadFilterNode | null = null;
  private speakerHp: BiquadFilterNode | null = null;
  private speakerBody: BiquadFilterNode | null = null;
  private speakerPeak: BiquadFilterNode | null = null;
  private speakerShaper: WaveShaperNode | null = null;
  private speakerLp: BiquadFilterNode | null = null;
  private dryGain: GainNode | null = null;
  private cabinetConvolver: ConvolverNode | null = null;
  private cabinetWet: GainNode | null = null;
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
  private silentAudioEl: HTMLAudioElement | null = null;
  private micSessionActive = false;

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
  private readonly totalCount = 21; // 2 wolf + 4 clean horns + 10 clean siren loops + 5 officer phrases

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
  private toneFreq = 5800;
  private micDb = 18;
  private sessionType: 'ambient' | 'playback' = 'ambient';
  private sguSystem: SguSystemId = 'hazard';
  private silverSpeaker: SilverSpeaker = 'hazard';
  private hazardManSharp = false;
  private manResponse: 'sharp' | 'smooth' = 'sharp';
  private lastClickAt = 0;

  private manConfig: ManPresetConfig = {
    ...DEFAULT_MAN_CONFIG,
    steps: [...DEFAULT_MAN_CONFIG.steps],
  };

  private currentHz = 0;
  private currentHorn = false;
  private currentWolf = false;
  private currentSounding = false;

  private phraseBuffers = new Map<PhraseId, AudioBuffer>();
  private phraseSrc: AudioBufferSourceNode | null = null;
  private phraseInput: AudioNode | null = null;
  private phraseToken = 0;
  private activePhrase: PhraseId | null = null;

  private wolfBuffers = new Map<'hazard' | 'alpan', AudioBuffer>();
  private wolfOneShot: AudioBufferSourceNode | null = null;
  private wolfSynthStop: (() => void) | null = null;
  private manHoldWolfTimer: number | null = null;
  private wolfBypassUntilRelease = false;

  private hornBuffers = new Map<SguSystemId, AudioBuffer>();
  private hornSrc: AudioBufferSourceNode | null = null;
  private hornEnvGain: GainNode | null = null;
  private hornWavPlaying = false;

  private sirenLoopBuffers = new Map<string, AudioBuffer>();
  private sirenLoopGain: GainNode | null = null;
  private sirenLoopSrc: AudioBufferSourceNode | null = null;
  private sirenLoopKey: string | null = null;

  private workletStatSeen = false;
  private hornPressAt = 0;
  private hornReleaseTimer: number | null = null;
  private manPressAt = 0;
  private manReleaseTimer: number | null = null;
  private manTapSeq = 0;
  private wantPtt = false;
  private micAuthPromise: Promise<boolean> | null = null;
  public lastMicError = '';

  private onStateChange?: (snap: EngineSnapshot) => void;
  private onTelemetry?: (hz: number, level: number) => void;

  private readonly curveWarm = makeHornCurve(0.04, 0.01);
  private readonly curveMid = makeHornCurve(0.12, 0.02);
  private readonly curveBell = makeHornCurve(0.24, 0.04);

  constructor(
    onStateChange?: (snap: EngineSnapshot) => void,
    onTelemetry?: (hz: number, level: number) => void
  ) {
    this.onStateChange = onStateChange;
    this.onTelemetry = onTelemetry;
    this.setupLifecycleListeners();
  }

  private setupLifecycleListeners() {
    if (typeof document === 'undefined') return;
    const tryResume = () => {
      this.syncAudioSession();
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
    if (type === 'ambient' && this.silentAudioEl && !this.silentAudioEl.paused) {
      try {
        this.silentAudioEl.pause();
      } catch {
        // Ignore
      }
    }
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
    if (getInlineAssets()?.wavBase64) return;
    const wavNames = [
      'clean/hazard_wolf',
      'model/alpan/wolf',
      ...HORN_SGU_IDS.map((id) => HORN_CLEAN_META[id].key),
      ...SIREN_CLEAN_LIST,
    ];
    await Promise.all([
      ...wavNames.map(async (name) => {
        try {
          const r = await fetch(`sounds/${name}.wav`, { headers: getAuthHeaders() });
          if (r.ok) {
            this.rawWavCache.set(name, await r.arrayBuffer());
          }
        } catch {
          // Offline cache handles it
        }
      }),
      ...PHRASE_IDS.map(async (id) => {
        try {
          await fetch(`sounds/phrases/${id}.mp3`, { headers: getAuthHeaders() });
        } catch {
          // Offline cache handles it
        }
      }),
    ]);
  }

  private createCabinetImpulse(ctx: AudioContext, duration = 0.65): AudioBuffer {
    const sr = ctx.sampleRate;
    const len = Math.max(256, Math.floor(sr * duration));
    const impulse = ctx.createBuffer(2, len, sr);
    // Street outdoor early reflections + 0.5-0.8s diffused asphalt/wall decay
    const earlyMs = [0, 3.6, 9.4, 18.2, 31.5, 48.0, 69.0];
    for (let c = 0; c < 2; c++) {
      const ch = impulse.getChannelData(c);
      for (const ms of earlyMs) {
        const idx = Math.floor(((ms + (c === 1 ? 1.8 : 0)) / 1000) * sr);
        if (idx >= 0 && idx < len) {
          ch[idx] += (c === 1 ? -0.24 : 0.26) * Math.exp(-ms / 48);
        }
      }
      for (let i = Math.floor(sr * 0.005); i < len; i++) {
        const t = i / sr;
        const env = Math.exp(-t / 0.14);
        ch[i] += (Math.random() * 2 - 1) * env * 0.048;
      }
    }
    return impulse;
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
    return v <= 0 ? 0 : Math.pow(v, 1.55);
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
        if (p && typeof p.catch === 'function') p.catch(() => {});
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
      }
      if (this.ctx && this.ctx.state === 'running') {
        return;
      }
      this.syncAudioSession();
      if (this.sessionType === 'playback' && (!this.silentAudioEl || this.silentAudioEl.paused)) {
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

    // Master compression-horn acoustic shaping: chest body + horn presence + smooth saturation
    this.speakerHp = ctx.createBiquadFilter();
    this.speakerHp.type = 'highpass';
    this.speakerHp.frequency.value = 68;
    this.speakerHp.Q.value = 0.72;

    this.speakerBody = ctx.createBiquadFilter();
    this.speakerBody.type = 'peaking';
    this.speakerBody.frequency.value = 460;
    this.speakerBody.Q.value = 0.9;
    this.speakerBody.gain.value = 2.6;

    this.speakerPeak = ctx.createBiquadFilter();
    this.speakerPeak.type = 'peaking';
    this.speakerPeak.frequency.value = 1650;
    this.speakerPeak.Q.value = 1.05;
    this.speakerPeak.gain.value = 2.5;

    this.speakerShaper = ctx.createWaveShaper();
    this.speakerShaper.curve = this.curveWarm;
    this.speakerShaper.oversample = '2x';

    this.speakerLp = ctx.createBiquadFilter();
    this.speakerLp.type = 'lowpass';
    this.speakerLp.frequency.value = 8200;
    this.speakerLp.Q.value = 0.65;

    this.dryGain = ctx.createGain();
    this.dryGain.gain.value = 1.0;

    // Optional cabinet convolver kept muted (0%) so MAN/HORN/sirens have zero unwanted echo
    this.cabinetConvolver = ctx.createConvolver();
    this.cabinetConvolver.buffer = this.createCabinetImpulse(ctx, 0.25);
    this.cabinetWet = ctx.createGain();
    this.cabinetWet.gain.value = 0;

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
    this.limiter.threshold.value = -0.5;
    this.limiter.knee.value = 6;
    this.limiter.ratio.value = 8;
    this.limiter.attack.value = 0.002;
    this.limiter.release.value = 0.05;

    this.sirenLoopGain = ctx.createGain();
    this.sirenLoopGain.gain.value = 0;
    this.sirenLoopGain.connect(this.toneFilter);

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.3;

    // Tactile crisp hardware relay click (~3ms)
    const cLen = Math.max(64, Math.floor(ctx.sampleRate * 0.0035));
    const cBuf = ctx.createBuffer(1, cLen, ctx.sampleRate);
    const cData = cBuf.getChannelData(0);
    for (let i = 0; i < cLen; i++) {
      const t = i / ctx.sampleRate;
      const win = Math.sin((Math.PI * i) / (cLen - 1));
      cData[i] = Math.sin(2 * Math.PI * 1850 * t) * Math.exp(-t / 0.0009) * win * 0.07;
    }
    this.clickBuffer = cBuf;

    this.toneFilter.connect(this.speakerHp);
    this.speakerHp.connect(this.speakerBody);
    this.speakerBody.connect(this.speakerPeak);
    this.speakerPeak.connect(this.speakerShaper);
    this.speakerShaper.connect(this.speakerLp);

    this.speakerLp.connect(this.dryGain);
    this.dryGain.connect(this.masterGain);

    this.speakerLp.connect(this.cabinetConvolver);
    this.cabinetConvolver.connect(this.cabinetWet);
    this.cabinetWet.connect(this.masterGain);

    this.speakerLp.connect(this.delayNode);
    this.delayNode.connect(this.delayFeedback);
    this.delayFeedback.connect(this.delayNode);
    this.delayNode.connect(this.delayWet);
    this.delayWet.connect(this.masterGain);

    this.speakerLp.connect(this.convolver);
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
    phrasePres.gain.value = 4.2;
    const phraseBoost = ctx.createGain();
    phraseBoost.gain.value = 1.18;
    phraseHp.connect(phrasePres);
    phrasePres.connect(phraseBoost);
    phraseBoost.connect(this.masterGain);
    this.phraseInput = phraseHp;

    this.applySpeakerProfile();
  }

  private applySpeakerProfile() {
    if (
      !this.ctx ||
      !this.speakerHp ||
      !this.speakerBody ||
      !this.speakerPeak ||
      !this.speakerShaper ||
      !this.speakerLp
    ) {
      return;
    }
    const t = this.ctx.currentTime;
    if (this.silverSpeaker === 'bell') {
      // "Колокол": собранный верхний рупор 420–4600 Гц без песка
      this.speakerHp.frequency.setTargetAtTime(420, t, 0.018);
      this.speakerHp.Q.setTargetAtTime(0.8, t, 0.018);
      this.speakerBody.frequency.setTargetAtTime(650, t, 0.018);
      this.speakerBody.gain.setTargetAtTime(0, t, 0.018);
      this.speakerPeak.frequency.setTargetAtTime(2100, t, 0.018);
      this.speakerPeak.Q.setTargetAtTime(1.8, t, 0.018);
      this.speakerPeak.gain.setTargetAtTime(7.5, t, 0.018);
      this.speakerLp.frequency.setTargetAtTime(4600, t, 0.018);
      this.speakerLp.Q.setTargetAtTime(0.8, t, 0.018);
      this.speakerShaper.curve = this.curveBell;
    } else if (this.silverSpeaker === 'mid') {
      // "Среднее": плотная середина 220–2400 Гц
      this.speakerHp.frequency.setTargetAtTime(220, t, 0.018);
      this.speakerHp.Q.setTargetAtTime(0.75, t, 0.018);
      this.speakerBody.frequency.setTargetAtTime(520, t, 0.018);
      this.speakerBody.gain.setTargetAtTime(1.5, t, 0.018);
      this.speakerPeak.frequency.setTargetAtTime(950, t, 0.018);
      this.speakerPeak.Q.setTargetAtTime(1.2, t, 0.018);
      this.speakerPeak.gain.setTargetAtTime(3.5, t, 0.018);
      this.speakerLp.frequency.setTargetAtTime(2400, t, 0.018);
      this.speakerLp.Q.setTargetAtTime(1.15, t, 0.018);
      this.speakerShaper.curve = this.curveMid;
    } else {
      // "Hazard 7007": широкий чистый рупор 145–4800 Гц (пропускает и Грач 235 Гц, и верха Hazard)
      this.speakerHp.frequency.setTargetAtTime(145, t, 0.018);
      this.speakerHp.Q.setTargetAtTime(0.72, t, 0.018);
      this.speakerBody.frequency.setTargetAtTime(620, t, 0.018);
      this.speakerBody.gain.setTargetAtTime(2.4, t, 0.018);
      this.speakerPeak.frequency.setTargetAtTime(1360, t, 0.018);
      this.speakerPeak.Q.setTargetAtTime(1.1, t, 0.018);
      this.speakerPeak.gain.setTargetAtTime(3.6, t, 0.018);
      this.speakerLp.frequency.setTargetAtTime(4800, t, 0.018);
      this.speakerLp.Q.setTargetAtTime(0.72, t, 0.018);
      this.speakerShaper.curve = this.curveWarm;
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

  private async createScriptProcessorNode(
    ctx: AudioContext,
    inline?: InlineAssets
  ): Promise<AudioNode | null> {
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
          s.src = 'hazard-worklet.js?v=20261206c';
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

  private replayToSynth() {
    if (!this.sendFn) return;
    this.sendFn({ type: 'sgu', id: this.sguSystem });
    this.sendFn({ type: 'hazardManMode', sharp: this.hazardManSharp });
    this.sendFn({ type: 'manResponse', mode: this.manResponse });
    this.sendFn({ type: 'ducking', enabled: this.duckingEnabled });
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
          blobUrl = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
          await ctx.audioWorklet.addModule(blobUrl);
        } else {
          const r = await fetch('hazard-worklet.js?v=20261206c', { headers: getAuthHeaders() });
          if (!r.ok) throw new Error('Worklet access denied');
          const text = await r.text();
          blobUrl = URL.createObjectURL(new Blob([text], { type: 'application/javascript' }));
          await ctx.audioWorklet.addModule(blobUrl);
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
    this.replayToSynth();
    if (ctx.state !== 'running') {
      ctx.resume().catch(() => {});
    }
    this.emit();

    // Pre-decode wolf packs and officer voice phrases in background
    void this.loadAuxiliaryAudio();

    if (usingWorklet && typeof window !== 'undefined') {
      const verifyWorklet = () => {
        if (this.workletStatSeen || !this.ctx || !this.toneFilter) return;
        if (this.ctx.state !== 'running') {
          window.setTimeout(verifyWorklet, 1400);
          return;
        }
        window.setTimeout(async () => {
          if (this.workletStatSeen || !this.ctx || !this.toneFilter || this.ctx.state !== 'running') {
            return;
          }
          try {
            if (this.workletNode) this.workletNode.disconnect();
            const sp = await this.createScriptProcessorNode(this.ctx, inline);
            if (sp) {
              sp.connect(this.toneFilter);
              this.workletNode = sp;
              this.replayToSynth();
            }
          } catch {
            // Ignore fallback errors
          }
        }, 1600);
      };
      window.setTimeout(verifyWorklet, 2400);
    }
  }

  private async loadAuxiliaryAudio(): Promise<void> {
    if (!this.ctx) return;
    const inline = getInlineAssets();

    const fetchWavBuffer = async (key: string): Promise<AudioBuffer | null> => {
      try {
        let ab: ArrayBuffer | null = null;
        if (inline?.wavBase64?.[key]) {
          ab = base64ToArrayBuffer(inline.wavBase64[key]);
        } else if (this.rawWavCache.has(key)) {
          ab = this.rawWavCache.get(key)!;
        } else {
          const r = await fetch(`sounds/${key}.wav`, { headers: getAuthHeaders() });
          if (r.ok) {
            ab = await r.arrayBuffer();
            this.rawWavCache.set(key, ab);
          }
        }
        if (!ab || !this.ctx) return null;
        return await this.ctx.decodeAudioData(ab.slice(0));
      } catch {
        return null;
      }
    };

    const loadWolves = Promise.all([
      fetchWavBuffer('clean/hazard_wolf').then((buf) => {
        if (buf) {
          this.wolfBuffers.set('hazard', buf);
          this.loadedCount++;
          this.emit();
        }
      }),
      fetchWavBuffer('model/alpan/wolf').then((buf) => {
        if (buf) {
          this.wolfBuffers.set('alpan', buf);
          this.loadedCount++;
          this.emit();
        }
      }),
    ]);

    const loadCleanHorns = Promise.all(
      HORN_SGU_IDS.map((id) =>
        fetchWavBuffer(HORN_CLEAN_META[id].key).then((buf) => {
          if (buf) {
            this.hornBuffers.set(id, buf);
            this.loadedCount++;
            this.emit();
          }
        })
      )
    );

    const loadCleanSirens = Promise.all(
      SIREN_CLEAN_LIST.map((key) =>
        fetchWavBuffer(key).then((buf) => {
          if (buf) {
            this.sirenLoopBuffers.set(key, buf);
            this.loadedCount++;
            this.emit();
          }
        })
      )
    );

    const loadPhrases = Promise.all(
      PHRASE_IDS.map(async (id) => {
        try {
          const decoded = await this.decodePhrase(id);
          if (decoded) {
            this.loadedCount++;
            this.emit();
          }
        } catch {
          // Non-blocking
        }
      })
    );

    await Promise.all([loadWolves, loadCleanHorns, loadCleanSirens, loadPhrases]);
  }

  private startHornWav(): boolean {
    if (!this.ctx || !this.toneFilter || this.hornSrc) return false;
    const buf = this.hornBuffers.get(this.sguSystem);
    if (!buf) return false;

    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.loopStart = Math.min(Math.max(0, buf.duration - 0.025), HORN_CLEAN_META[this.sguSystem].loopStart);
    src.loopEnd = buf.duration;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.98, t + 0.008);

    src.connect(g);
    g.connect(this.toneFilter);
    src.start(t, 0);

    this.hornSrc = src;
    this.hornEnvGain = g;
    this.hornWavPlaying = true;
    return true;
  }

  private stopHornWav(immediate = false): void {
    const src = this.hornSrc;
    const g = this.hornEnvGain;
    this.hornSrc = null;
    this.hornEnvGain = null;
    this.hornWavPlaying = false;
    if (!src && !g) return;

    if (immediate || !this.ctx) {
      try {
        src?.stop();
      } catch {
        // Ignore
      }
      try {
        src?.disconnect();
        g?.disconnect();
      } catch {
        // Ignore
      }
      return;
    }

    const t = this.ctx.currentTime;
    if (g) {
      try {
        g.gain.cancelScheduledValues(t);
        g.gain.setValueAtTime(g.gain.value, t);
        g.gain.setTargetAtTime(0.0001, t, 0.012);
      } catch {
        // Ignore
      }
    }
    try {
      src?.stop(t + 0.085);
    } catch {
      // Ignore
    }
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        try {
          src?.disconnect();
          g?.disconnect();
        } catch {
          // Ignore
        }
      }, 120);
    }
  }

  private ensureSirenLoop(key: string): boolean {
    if (!this.ctx || !this.sirenLoopGain) return false;
    const buf = this.sirenLoopBuffers.get(key);
    if (!buf) return false;
    if (this.sirenLoopSrc && this.sirenLoopKey === key) return true;

    this.stopSirenLoop(true);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.loopStart = 0;
    src.loopEnd = buf.duration;
    src.connect(this.sirenLoopGain);
    src.start(this.ctx.currentTime, 0);
    this.sirenLoopSrc = src;
    this.sirenLoopKey = key;
    return true;
  }

  private stopSirenLoop(immediate = false): void {
    const src = this.sirenLoopSrc;
    this.sirenLoopSrc = null;
    this.sirenLoopKey = null;
    if (this.ctx && this.sirenLoopGain) {
      const t = this.ctx.currentTime;
      try {
        this.sirenLoopGain.gain.cancelScheduledValues(t);
        this.sirenLoopGain.gain.setValueAtTime(this.sirenLoopGain.gain.value, t);
        if (immediate) {
          this.sirenLoopGain.gain.setValueAtTime(0, t);
        } else {
          this.sirenLoopGain.gain.linearRampToValueAtTime(0, t + 0.014);
        }
      } catch {
        // Ignore
      }
    }
    if (!src) return;
    if (immediate || !this.ctx) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore
      }
      return;
    }
    const stopAt = this.ctx.currentTime + 0.025;
    try {
      src.stop(stopAt);
    } catch {
      // Ignore
    }
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        try {
          src.disconnect();
        } catch {
          // Ignore
        }
      }, 60);
    }
  }

  private estimateAnalyserHz(): number {
    if (!this.analyser || !this.ctx || !this.powered) return 0;
    this.analyser.getFloatTimeDomainData(this.analyserBuf);
    const buf = this.analyserBuf;
    let maxAbs = 0;
    for (let i = 0; i < buf.length; i++) {
      const a = buf[i] < 0 ? -buf[i] : buf[i];
      if (a > maxAbs) maxAbs = a;
    }
    if (maxAbs < 0.015) return 0;
    const crossings: number[] = [];
    for (let i = 1; i < buf.length; i++) {
      if (buf[i - 1] <= 0 && buf[i] > 0) {
        crossings.push(i);
      }
    }
    if (crossings.length < 3) return 0;
    const avgPeriod = (crossings[crossings.length - 1] - crossings[0]) / (crossings.length - 1);
    const est = this.ctx.sampleRate / Math.max(1, avgPeriod);
    return est >= 180 && est <= 2800 ? Math.round(est) : 0;
  }

  private handleStat(m: SynthMessage) {
    if (m.type !== 'stat') return;
    this.workletStatSeen = true;
    let f = typeof m.f === 'number' ? m.f : 0;
    const horn = Boolean(m.horn) || this.hornWavPlaying;
    const wolf = this.currentWolf;
    const wavLoopActive = Boolean(this.sirenLoopSrc && this.sirenLoopKey && !this.hornHeld);
    const sounding = Boolean(m.sounding) || wolf || this.hornWavPlaying || wavLoopActive;
    if ((f === 0 || horn || wavLoopActive) && this.powered && (this.hornWavPlaying || wavLoopActive)) {
      const est = this.estimateAnalyserHz();
      if (est > 0) f = est;
    }
    this.currentHz = f;
    this.onTelemetry?.(this.powered ? f : 0, this.getMeterLevel());
    if (horn !== this.currentHorn || sounding !== this.currentSounding) {
      this.currentHorn = horn;
      this.currentSounding = sounding;
      this.emit();
    }
  }

  private clearManHoldWolfTimer() {
    if (this.manHoldWolfTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.manHoldWolfTimer);
      this.manHoldWolfTimer = null;
    }
  }

  private stopWolfOneShot() {
    if (this.wolfOneShot) {
      try {
        this.wolfOneShot.onended = null;
        this.wolfOneShot.stop();
        this.wolfOneShot.disconnect();
      } catch {
        // Ignore
      }
      this.wolfOneShot = null;
    }
    if (this.wolfSynthStop) {
      try {
        this.wolfSynthStop();
      } catch {
        // Ignore
      }
      this.wolfSynthStop = null;
    }
    this.currentWolf = false;
  }

  private playSynthWolfFallback() {
    if (!this.ctx || !this.toneFilter) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const g = ctx.createGain();

    osc.type = 'sawtooth';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(1180, t + 0.35);
    osc.frequency.exponentialRampToValueAtTime(920, t + 1.15);
    osc.frequency.exponentialRampToValueAtTime(420, t + 2.05);

    osc2.frequency.setValueAtTime(260, t);
    osc2.frequency.exponentialRampToValueAtTime(590, t + 0.35);
    osc2.frequency.exponentialRampToValueAtTime(210, t + 2.05);

    lfo.frequency.setValueAtTime(7.5, t);
    lfoGain.gain.setValueAtTime(16, t);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.65, t + 0.06);
    g.gain.setValueAtTime(0.65, t + 1.45);
    g.gain.exponentialRampToValueAtTime(0.001, t + 2.15);

    osc.connect(g);
    osc2.connect(g);
    g.connect(this.toneFilter);

    this.currentWolf = true;
    const cleanup = () => {
      try {
        osc.stop();
        osc2.stop();
        lfo.stop();
        g.disconnect();
      } catch {
        // Ignore
      }
      if (this.wolfSynthStop === cleanup) {
        this.wolfSynthStop = null;
        this.currentWolf = false;
        this.pushState();
        this.emit();
      }
    };
    this.wolfSynthStop = cleanup;
    osc.onended = cleanup;

    osc.start(t);
    osc2.start(t);
    lfo.start(t);
    osc.stop(t + 2.18);
    osc2.stop(t + 2.18);
    lfo.stop(t + 2.18);
    this.pushState();
    this.emit();
  }

  public playWolfOneShot() {
    if (!this.ctx || !this.toneFilter) return;
    this.stopWolfOneShot();
    const chosenBuf =
      this.wolfBuffers.get(this.sguSystem === 'hazard_alpan' ? 'alpan' : 'hazard') ??
      this.wolfBuffers.get('hazard') ??
      this.wolfBuffers.get('alpan');

    if (!chosenBuf) {
      this.playSynthWolfFallback();
      return;
    }

    const s = this.ctx.createBufferSource();
    s.buffer = chosenBuf;
    const g = this.ctx.createGain();
    const t = this.ctx.currentTime;
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.95, t + 0.012);
    s.connect(g);
    g.connect(this.toneFilter);
    this.currentWolf = true;
    s.onended = () => {
      try {
        g.disconnect();
      } catch {
        // Ignore
      }
      if (this.wolfOneShot === s) {
        this.wolfOneShot = null;
        this.currentWolf = false;
        this.pushState();
        this.emit();
      }
    };
    this.wolfOneShot = s;
    s.start(t, 0);
    this.pushState();
    this.emit();
  }

  public async triggerWolfHotkey(): Promise<void> {
    if (!this.powered) this.powered = true;
    await this.ensureStarted();
    if (this.currentWolf) {
      this.stopWolfOneShot();
      this.pushState();
      this.emit();
      return;
    }
    this.playWolfOneShot();
  }

  public setSguSystem(id: SguSystemId) {
    this.sguSystem = id;
    this.clearManHoldWolfTimer();
    this.stopWolfOneShot();
    this.stopHornWav(true);
    this.stopSirenLoop(true);
    this.sendFn?.({ type: 'sgu', id });
    this.pushState();
  }

  private pushManMelodyConfigToWorklet() {
    if (!this.sendFn) return;
    const isSweep = this.manConfig.presetId === 'standard';
    const customRange =
      this.manConfig.presetId !== 'standard' ||
      this.manConfig.fMin !== DEFAULT_MAN_CONFIG.fMin ||
      this.manConfig.fMax !== DEFAULT_MAN_CONFIG.fMax;
    const stepMs = Math.round(240 / Math.max(0.5, Math.min(2.5, this.manConfig.speed || 1)));
    this.sendFn({
      type: 'melodyConfig',
      fMin: this.manConfig.fMin,
      fMax: this.manConfig.fMax,
      customRange,
      speed: this.manConfig.speed,
      notes: this.manConfig.steps,
      stepMs,
      sharp: this.manConfig.transition === 'step',
      isSweep,
    });
  }

  public setManConfig(cfg: ManPresetConfig) {
    const fMin = Math.round(Math.max(300, Math.min(2000, cfg.fMin || DEFAULT_MAN_CONFIG.fMin)));
    const fMax = Math.round(Math.max(fMin + 40, Math.min(2400, cfg.fMax || DEFAULT_MAN_CONFIG.fMax)));
    const speed = Math.max(0.5, Math.min(2.5, Number(cfg.speed) || 1));
    const rawSteps = Array.isArray(cfg.steps) ? cfg.steps : [fMin, fMax];
    const cleanSteps = rawSteps
      .map((s) => Math.round(Math.max(300, Math.min(2400, Number(s) || fMin))))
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
    this.pushManMelodyConfigToWorklet();
  }

  public setDuckingEnabled(on: boolean) {
    this.duckingEnabled = on;
    this.sendFn?.({ type: 'ducking', enabled: on });
    this.pushState();
  }

  public setSilverSpeaker(speaker: SilverSpeaker) {
    this.silverSpeaker = speaker;
    this.applySpeakerProfile();
  }

  public setHazardManSharp(sharp: boolean) {
    this.hazardManSharp = Boolean(sharp);
    this.sendFn?.({ type: 'hazardManMode', sharp: this.hazardManSharp });
  }

  public setManResponse(mode: 'sharp' | 'smooth') {
    this.manResponse = mode === 'smooth' ? 'smooth' : 'sharp';
    this.sendFn?.({ type: 'manResponse', mode: this.manResponse });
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
    if (this.ready && this.sendFn && this.ctx && this.ctx.state === 'running') {
      this.sendFn({ type: 'short' });
      this.pushState();
      this.emit();
      return;
    }
    this.pushState();
    this.emit();
    await this.ensureStarted();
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
      if (this.mode === 'hilo') return TONE_CODE.yelp;
      if (this.mode === 'wail') return TONE_CODE.yelp;
      if (this.mode === 'yelp') return TONE_CODE.phaser;
      if (this.mode === 'phaser') return TONE_CODE.phaser;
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
    if (this.sguSystem === 'hazard' && this.mode === 'phaser') {
      return 'wolf';
    }
    if (this.isPrimarySirenMode(this.mode)) {
      return 'off';
    }
    return this.manStyle === 'wolf' ? 'wolf' : 'manual';
  }

  private pushState() {
    const muteMic = this.pttHeld && !!this.micStream;
    const wolfPlaying = this.currentWolf;
    const effTone = wolfPlaying ? 0 : this.getEffectiveTone();
    const toneName =
      effTone === 1
        ? 'wail'
        : effTone === 2
        ? 'yelp'
        : effTone === 3
        ? 'hilo'
        : effTone === 4
        ? 'phaser'
        : effTone === 5
        ? 'melody'
        : null;

    const wantHornWav = this.powered && this.hornHeld && !muteMic;
    if (wantHornWav) {
      if (!this.hornWavPlaying && this.ready) {
        this.startHornWav();
      }
    } else if (this.hornWavPlaying) {
      this.stopHornWav(false);
    }

    const desiredLoopKey =
      this.powered && !muteMic && !wolfPlaying && toneName
        ? SIREN_CLEAN_KEYS[`${this.sguSystem}:${toneName}`] ?? null
        : null;
    const usingRealSirenLoop =
      Boolean(desiredLoopKey && this.sirenLoopBuffers.has(desiredLoopKey)) &&
      this.ensureSirenLoop(desiredLoopKey!);

    if (usingRealSirenLoop && this.ctx && this.sirenLoopGain) {
      // HORN has absolute hardware priority over active siren (fixes muffled HORN over WAIL/YELP/HI-LO)
      const targetGain = this.hornHeld
        ? 0
        : this.duckingEnabled && (this.manHeld || this.pulsarHeld || !!this.activePhrase)
        ? 0.22
        : 0.86;
      const rampSec = this.hornHeld ? 0.004 : 0.018;
      this.ramp(this.sirenLoopGain.gain, targetGain, rampSec);
    } else if (this.sirenLoopSrc) {
      this.stopSirenLoop(false);
    }

    if (this.ready && this.sendFn) {
      const role = this.getManRole();
      const toneVal = usingRealSirenLoop ? 0 : effTone;
      const manVal =
        role === 'wolf' || this.wolfBypassUntilRelease ? 'off' : role;
      this.sendFn({
        type: 'state',
        s: {
          power: this.powered,
          tone: toneVal,
          selectedTone: 1,
          horn: this.hornHeld && !this.hornWavPlaying,
          hornDuck: this.hornHeld,
          mute: muteMic,
          man: manVal,
          manSeq: this.manTapSeq,
          manHeld:
            (this.manHeld && !this.wolfBypassUntilRelease && role !== 'wolf') ||
            this.pulsarHeld,
        },
      });
    }

    const role = this.getManRole();
    const manSounds = (this.manHeld || this.pulsarHeld) && role !== 'off';

    if (this.ctx && this.radioGate) {
      const radioOn = this.powered && this.mode === 'radio';
      this.ramp(this.radioGate.gain, radioOn ? 1 : 0, 0.05);
    }
    if (this.ctx && this.radioDuckGain) {
      const duckVal =
        this.hornHeld || manSounds || muteMic || wolfPlaying
          ? this.duckingEnabled
            ? 0.22
            : 0.14
          : 1.0;
      this.ramp(this.radioDuckGain.gain, duckVal, 0.03);
    }
    if (this.ctx && this.micGate) {
      this.ramp(this.micGate.gain, muteMic ? 1 : 0, 0.01);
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
    if (!this.beepEnabled || !this.ctx || !this.masterGain || !this.clickBuffer) return;
    const now = performance.now();
    if (now - this.lastClickAt < 75) return;
    this.lastClickAt = now;
    const src = this.ctx.createBufferSource();
    src.buffer = this.clickBuffer;
    const g = this.ctx.createGain();
    g.gain.value = strong ? 0.16 : 0.09;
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
      if (this.manReleaseTimer !== null) {
        window.clearTimeout(this.manReleaseTimer);
        this.manReleaseTimer = null;
      }
      this.clearManHoldWolfTimer();
      this.stopWolfOneShot();
      this.stopHornWav(true);
      this.stopSirenLoop(true);
      this.wolfBypassUntilRelease = false;
      this.hornHeld = false;
      this.manHeld = false;
      this.pulsarHeld = false;
      this.wantPtt = false;
      this.pttHeld = false;
      this.mode = 'standby';
      this.stopPhrase(true);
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
    this.clearManHoldWolfTimer();
    if (nextMode !== 'phaser') {
      this.stopWolfOneShot();
    }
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

  public async pressMan(): Promise<void> {
    if (!this.powered) this.powered = true;
    const hadPendingRelease = this.manReleaseTimer !== null;
    if (this.manReleaseTimer !== null) {
      window.clearTimeout(this.manReleaseTimer);
      this.manReleaseTimer = null;
    }
    const wasHeld = this.manHeld;
    this.manPressAt = performance.now();
    this.manHeld = true;
    if (!wasHeld || hadPendingRelease) {
      this.manTapSeq++;
    }
    this.wolfBypassUntilRelease = false;

    // Hazard 7007 in PULSAR mode: short tap restarts PULSAR, hold >=260ms triggers WOLF
    if (this.sguSystem === 'hazard' && this.mode === 'phaser') {
      if (!wasHeld) {
        this.sendFn?.({ type: 'restartCycle' });
        this.clearManHoldWolfTimer();
        if (typeof window !== 'undefined') {
          this.manHoldWolfTimer = window.setTimeout(() => {
            this.manHoldWolfTimer = null;
            if (this.manHeld && this.powered && this.sguSystem === 'hazard' && this.mode === 'phaser') {
              this.playWolfOneShot();
            }
          }, 260);
        }
      }
      this.pushState();
      this.emit();
      await this.ensureStarted();
      return;
    }

    // Primary siren mode (WAIL / YELP / HILO / PULSAR) + MAN button
    if (this.isPrimarySirenMode(this.mode)) {
      if (this.manSiren === 'toggle') {
        this.altActive = !this.altActive;
      } else {
        this.altActive = true;
      }
      this.pushState();
      this.emit();
      await this.ensureStarted();
      this.pushState();
      this.emit();
      return;
    }

    // STANDBY / PA / RADIO + MAN: either explicit WOLF mode or Manual Siren sweep
    const role = this.getManRole();
    if (role === 'wolf' && !wasHeld && !this.pttHeld) {
      this.pushState();
      this.emit();
      await this.ensureStarted();
      if (this.manHeld && !this.pttHeld) {
        this.playWolfOneShot();
      }
      return;
    }

    this.pushState();
    this.emit();
    if (this.ready && this.ctx && this.ctx.state === 'running') {
      return;
    }
    await this.ensureStarted();
    this.pushState();
    this.emit();
  }

  public releaseMan(): void {
    if (!this.manHeld) return;
    if (this.manReleaseTimer !== null) {
      window.clearTimeout(this.manReleaseTimer);
      this.manReleaseTimer = null;
    }

    const finalizeRelease = () => {
      this.manHeld = false;
      this.clearManHoldWolfTimer();
      this.wolfBypassUntilRelease = false;
      if (this.currentWolf && this.sguSystem === 'hazard' && this.mode === 'phaser') {
        this.stopWolfOneShot();
      }
      if (this.isPrimarySirenMode(this.mode) && this.manSiren === 'hold') {
        this.altActive = false;
      }
      this.pushState();
      this.emit();
    };

    const elapsed = performance.now() - this.manPressAt;
    const minManualPulseMs = this.manResponse === 'sharp' ? 22 : 45;
    if (
      !this.isPrimarySirenMode(this.mode) &&
      this.getManRole() === 'manual' &&
      elapsed < minManualPulseMs &&
      typeof window !== 'undefined'
    ) {
      this.manReleaseTimer = window.setTimeout(() => {
        this.manReleaseTimer = null;
        finalizeRelease();
      }, minManualPulseMs - elapsed);
      return;
    }

    finalizeRelease();
  }

  public async pressHorn(): Promise<void> {
    if (!this.powered) this.powered = true;
    if (this.hornReleaseTimer !== null) {
      window.clearTimeout(this.hornReleaseTimer);
      this.hornReleaseTimer = null;
    }
    this.hornPressAt = performance.now();
    this.hornHeld = true;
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
    const elapsed = performance.now() - this.hornPressAt;
    const minPulseMs = 60;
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
        this.micSessionActive = true;
        this.syncAudioSession('play-and-record');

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
      const res = await fetch(`sounds/phrases/${id}.mp3`, { headers: getAuthHeaders() });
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
    this.clearManHoldWolfTimer();
    this.stopWolfOneShot();
    this.stopHornWav(true);
    this.stopSirenLoop(true);
    this.wolfBypassUntilRelease = false;
    if (this.hornReleaseTimer !== null) {
      window.clearTimeout(this.hornReleaseTimer);
      this.hornReleaseTimer = null;
    }
    if (this.manReleaseTimer !== null) {
      window.clearTimeout(this.manReleaseTimer);
      this.manReleaseTimer = null;
    }
    this.hornHeld = false;
    this.wantPtt = false;
    this.pttHeld = false;
    this.stopPhrase(true);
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
      hornActive: this.currentHorn || this.hornWavPlaying,
      wolfActive: this.currentWolf,
      pulsarActive: this.powered && this.pulsarHeld,
      sounding:
        this.powered &&
        (this.currentSounding ||
          this.currentWolf ||
          this.hornWavPlaying ||
          Boolean(this.sirenLoopSrc && this.sirenLoopKey)),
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
