import { useCallback, useEffect, useRef, useState } from 'react';
import { PnevmaAudioController, type PnevmaSoundId } from '../audio/pnevmaAudio';
import type { SirenAudioEngine } from '../audio/sirenEngine';

export type CornerKey = 'fl' | 'fr' | 'rl' | 'rr';

export interface CornerLevels {
  fl: number;
  fr: number;
  rl: number;
  rr: number;
}

export interface AirMistPulse {
  id: number;
  front: boolean;
  rear: boolean;
}

export interface UsePnevmaVehicleArgs {
  getEngine: () => SirenAudioEngine | null;
  onHaptic: (pattern?: number | number[]) => void;
}

type CarSoundKey = 'start' | 'idle' | 'roar' | 'sparks';

const CAR_AUDIO_FILES: Record<CarSoundKey, string> = {
  start: 'assets/audio/car/car_start.wav',
  idle: 'assets/audio/car/car_idle.wav',
  roar: 'assets/audio/car/car_roar.wav',
  sparks: 'assets/audio/car/car_sparks.wav',
};

export const MAX_CAMRY_SPEED_KMH = 320;

export function usePnevmaVehicle({ getEngine, onHaptic }: UsePnevmaVehicleArgs) {
  const audioRef = useRef<PnevmaAudioController | null>(null);
  if (!audioRef.current) {
    audioRef.current = new PnevmaAudioController();
  }

  const [levels, setLevels] = useState<CornerLevels>({ fl: 68, fr: 68, rl: 68, rr: 68 });
  const [statusLabel, setStatusLabel] = useState<string>('ГОТОВО · НАЖМИ КНОПКУ');
  const [backlightOn, setBacklightOn] = useState<boolean>(true);
  const [pressedId, setPressedId] = useState<string | null>(null);

  const [engineRunning, setEngineRunning] = useState<boolean>(false);
  const [engineCranking, setEngineCranking] = useState<boolean>(false);
  const [driving, setDriving] = useState<boolean>(false);
  const [targetSpeedKmH, setTargetSpeedKmH] = useState<number>(140);
  const [currentSpeedKmH, setCurrentSpeedKmH] = useState<number>(0);

  const [headlightsOn, setHeadlightsOn] = useState<boolean>(false);
  const [strobesOn, setStrobesOn] = useState<boolean>(false);
  const [hazardOn, setHazardOn] = useState<boolean>(false);
  const [hazardBlinkPhase, setHazardBlinkPhase] = useState<boolean>(false);
  const [pnevmaMuted, setPnevmaMuted] = useState<boolean>(false);
  const pnevmaMutedRef = useRef<boolean>(false);
  pnevmaMutedRef.current = pnevmaMuted;

  const [mistPulse, setMistPulse] = useState<AirMistPulse>({ id: 0, front: false, rear: false });

  const animTimerRef = useRef<number | null>(null);
  const crankTimerRef = useRef<number | null>(null);

  const rawArrayBuffersRef = useRef<Partial<Record<CarSoundKey, ArrayBuffer>>>({});
  const decodedBuffersRef = useRef<Partial<Record<CarSoundKey, AudioBuffer>>>({});
  const prefetchStartedRef = useRef<boolean>(false);

  // Single steady monotonous car engine loop + asphalt sparks loop
  const liveCarNodesRef = useRef<{
    engineSrc: AudioBufferSourceNode;
    engineFilter: BiquadFilterNode;
    engineGain: GainNode;
    sparksSrc: AudioBufferSourceNode | null;
    sparksGain: GainNode | null;
  } | null>(null);

  const getBus = useCallback(() => {
    const engine = getEngine();
    if (!engine) return null;
    engine.unlock();
    return engine.getAudioBusSync();
  }, [getEngine]);

  const fetchCarWavRaw = useCallback(async (key: CarSoundKey): Promise<ArrayBuffer | null> => {
    const existing = rawArrayBuffersRef.current[key];
    if (existing) return existing.slice(0);
    const rel = CAR_AUDIO_FILES[key];
    for (const url of [rel, `/${rel}`]) {
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const ab = await res.arrayBuffer();
        rawArrayBuffersRef.current[key] = ab;
        return ab.slice(0);
      } catch {
        // Try fallback URL
      }
    }
    return null;
  }, []);

  const ensureCarBuffer = useCallback(
    async (ctx: AudioContext, key: CarSoundKey): Promise<AudioBuffer | null> => {
      const cached = decodedBuffersRef.current[key];
      if (cached) {
        return cached;
      }
      const raw = await fetchCarWavRaw(key);
      if (!raw) return null;
      try {
        const decoded = await ctx.decodeAudioData(raw);
        decodedBuffersRef.current[key] = decoded;
        return decoded;
      } catch {
        return null;
      }
    },
    [fetchCarWavRaw]
  );

  const stopLiveCarAudio = useCallback(() => {
    const cur = liveCarNodesRef.current;
    if (!cur) return;
    liveCarNodesRef.current = null;
    try {
      const now = cur.engineGain.context.currentTime;
      cur.engineGain.gain.cancelScheduledValues(now);
      cur.engineGain.gain.setValueAtTime(Math.max(0.0001, cur.engineGain.gain.value), now);
      cur.engineGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      cur.engineSrc.stop(now + 0.16);

      if (cur.sparksGain && cur.sparksSrc) {
        cur.sparksGain.gain.cancelScheduledValues(now);
        cur.sparksGain.gain.setValueAtTime(Math.max(0.0001, cur.sparksGain.gain.value), now);
        cur.sparksGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
        cur.sparksSrc.stop(now + 0.12);
      }
    } catch {
      // Ignore teardown
    }
  }, []);

  const isScraping =
    engineRunning &&
    currentSpeedKmH > 8 &&
    (Math.min(levels.fl, levels.fr) <= 7 || Math.min(levels.rl, levels.rr) <= 7);

  const syncLiveCarAudio = useCallback(
    (running: boolean, speed: number, scraping: boolean, muted: boolean) => {
      if (!running || muted) {
        stopLiveCarAudio();
        return;
      }
      const bus = getBus();
      if (!bus) return;
      const { ctx, destination } = bus;

      const startOrUpdate = async () => {
        if (!liveCarNodesRef.current) {
          const [engineBuf, sparksBuf] = await Promise.all([
            ensureCarBuffer(ctx, 'idle'),
            ensureCarBuffer(ctx, 'sparks'),
          ]);
          if (!engineBuf || liveCarNodesRef.current) return;

          try {
            const now = ctx.currentTime;
            const engineSrc = ctx.createBufferSource();
            engineSrc.buffer = engineBuf;
            engineSrc.loop = true;

            const engineFilter = ctx.createBiquadFilter();
            engineFilter.type = 'lowpass';
            engineFilter.frequency.value = 650;
            engineFilter.Q.value = 0.7;

            const engineGain = ctx.createGain();
            engineGain.gain.setValueAtTime(0.001, now);
            engineGain.gain.exponentialRampToValueAtTime(0.28, now + 0.24);

            engineSrc.connect(engineFilter);
            engineFilter.connect(engineGain);
            engineGain.connect(destination);
            engineSrc.start(now);

            let sparksSrc: AudioBufferSourceNode | null = null;
            let sparksGain: GainNode | null = null;
            if (sparksBuf) {
              sparksSrc = ctx.createBufferSource();
              sparksSrc.buffer = sparksBuf;
              sparksSrc.loop = true;
              sparksGain = ctx.createGain();
              sparksGain.gain.setValueAtTime(0.0001, now);
              sparksSrc.connect(sparksGain);
              sparksGain.connect(destination);
              sparksSrc.start(now);
            }

            liveCarNodesRef.current = {
              engineSrc,
              engineFilter,
              engineGain,
              sparksSrc,
              sparksGain,
            };
          } catch {
            return;
          }
        }

        const cur = liveCarNodesRef.current;
        if (!cur) return;
        const now = ctx.currentTime;
        const spdNorm = Math.min(1, Math.max(0, speed / MAX_CAMRY_SPEED_KMH));

        // Single monotonous smooth engine hum: evenly scales pitch & tone from 0 to 320 km/h
        const smoothRate = 0.96 + Math.pow(spdNorm, 0.85) * 0.78;
        const smoothCut = 620 + spdNorm * 1150;
        const smoothGain = 0.26 + spdNorm * 0.16;

        cur.engineSrc.playbackRate.setTargetAtTime(smoothRate, now, 0.16);
        cur.engineFilter.frequency.setTargetAtTime(smoothCut, now, 0.16);
        cur.engineGain.gain.setTargetAtTime(smoothGain, now, 0.16);

        if (cur.sparksGain && cur.sparksSrc) {
          const scrapeTarget = scraping ? 0.22 + spdNorm * 0.24 : 0.0001;
          cur.sparksGain.gain.setTargetAtTime(scrapeTarget, now, 0.08);
          cur.sparksSrc.playbackRate.setTargetAtTime(0.95 + spdNorm * 0.35, now, 0.1);
        }
      };

      void startOrUpdate();
    },
    [ensureCarBuffer, getBus, stopLiveCarAudio]
  );

  useEffect(() => {
    syncLiveCarAudio(engineRunning, currentSpeedKmH, isScraping, pnevmaMuted);
  }, [engineRunning, currentSpeedKmH, isScraping, pnevmaMuted, syncLiveCarAudio]);

  useEffect(() => {
    void audioRef.current?.prefetch();
    if (!prefetchStartedRef.current) {
      prefetchStartedRef.current = true;
      (['start', 'idle', 'sparks'] as CarSoundKey[]).forEach((k) => {
        void fetchCarWavRaw(k);
      });
    }
    return () => {
      audioRef.current?.stopAll();
      stopLiveCarAudio();
      if (animTimerRef.current !== null) window.clearInterval(animTimerRef.current);
      if (crankTimerRef.current !== null) window.clearTimeout(crankTimerRef.current);
    };
  }, [fetchCarWavRaw, stopLiveCarAudio]);

  // Smooth speedometer ramp: 0 км/ч parked -> accelerates all way to targetSpeedKmH (up to 320)
  useEffect(() => {
    const id = window.setInterval(() => {
      setCurrentSpeedKmH((prev) => {
        const goal = driving && engineRunning ? targetSpeedKmH : 0;
        const diff = goal - prev;
        if (Math.abs(diff) < 1.2) return goal;
        const step = diff > 0 ? Math.max(1.8, diff * 0.08) : Math.min(-2.8, diff * 0.11);
        return Math.max(0, Math.round(prev + step));
      });
    }, 45);
    return () => window.clearInterval(id);
  }, [driving, engineRunning, targetSpeedKmH]);

  // Real car starter crank & catch sample
  const playStarterCrankSound = useCallback(() => {
    if (pnevmaMutedRef.current) return;
    const bus = getBus();
    if (!bus) return;
    const { ctx, destination } = bus;
    void ensureCarBuffer(ctx, 'start').then((buf) => {
      if (!buf) return;
      try {
        const now = ctx.currentTime;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.75, now);
        src.connect(g);
        g.connect(destination);
        src.start(now);
      } catch {
        // Ignore
      }
    });
  }, [ensureCarBuffer, getBus]);

  // Crisp dry automotive hazard flasher relay click ("тик-так")
  const playRelayTick = useCallback(
    (onPhase: boolean) => {
      if (pnevmaMutedRef.current) return;
      const bus = getBus();
      if (!bus) return;
      const { ctx, destination } = bus;
      try {
        const now = ctx.currentTime;
        const len = Math.max(64, Math.floor(ctx.sampleRate * 0.009));
        const clickBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const ch = clickBuf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          const env = Math.exp(-i / (ctx.sampleRate * 0.0016));
          ch[i] = (Math.random() * 2 - 1) * env;
        }
        const src = ctx.createBufferSource();
        src.buffer = clickBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = onPhase ? 1950 : 1480;
        bp.Q.value = 1.8;

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.18, now);
        src.connect(bp);
        bp.connect(g);
        g.connect(destination);
        src.start(now);
      } catch {
        // Ignore
      }
    },
    [getBus]
  );

  // Authentic rock-solid hazard flasher cadence (420ms ON / 400ms OFF)
  useEffect(() => {
    if (!hazardOn) {
      setHazardBlinkPhase(false);
      return;
    }
    let mounted = true;
    let isLit = true;
    setHazardBlinkPhase(true);
    playRelayTick(true);
    const id = window.setInterval(() => {
      if (!mounted) return;
      isLit = !isLit;
      setHazardBlinkPhase(isLit);
      playRelayTick(isLit);
    }, 410);
    return () => {
      mounted = false;
      window.clearInterval(id);
    };
  }, [hazardOn, playRelayTick]);

  const animateCornersToward = useCallback(
    (targets: Partial<Record<CornerKey, number>>, stepMs = 42) => {
      if (animTimerRef.current !== null) {
        window.clearInterval(animTimerRef.current);
        animTimerRef.current = null;
      }
      const keys = Object.keys(targets) as CornerKey[];
      if (keys.length === 0) return;

      animTimerRef.current = window.setInterval(() => {
        setLevels((prev) => {
          let changed = false;
          const next = { ...prev };
          for (const k of keys) {
            const target = targets[k]!;
            const diff = target - prev[k];
            if (Math.abs(diff) <= 3.5) {
              if (next[k] !== target) {
                next[k] = target;
                changed = true;
              }
            } else {
              next[k] = Math.round(prev[k] + Math.sign(diff) * 3.8);
              changed = true;
            }
          }
          if (!changed && animTimerRef.current !== null) {
            window.clearInterval(animTimerRef.current);
            animTimerRef.current = null;
          }
          return next;
        });
      }, stepMs);
    },
    []
  );

  const triggerMist = useCallback((front: boolean, rear: boolean) => {
    setMistPulse((p) => ({ id: p.id + 1, front, rear }));
  }, []);

  const triggerSound = useCallback(
    (
      buttonKey: string,
      soundId: PnevmaSoundId,
      opts?: { playbackRate?: number; gain?: number; stopOppositeKeys?: string[] }
    ) => {
      if (pnevmaMuted) return;
      void audioRef.current?.triggerSound(buttonKey, soundId, getEngine(), opts);
    },
    [getEngine, pnevmaMuted]
  );

  const releaseHoldSound = useCallback(
    (buttonKey: string) => {
      if (animTimerRef.current !== null) {
        window.clearInterval(animTimerRef.current);
        animTimerRef.current = null;
      }
      if (!pnevmaMuted) {
        audioRef.current?.releaseButton(buttonKey, getEngine(), true);
      }
    },
    [getEngine, pnevmaMuted]
  );

  const handleToggleEngine = useCallback(() => {
    onHaptic([12, 18]);
    if (engineRunning || engineCranking) {
      if (crankTimerRef.current !== null) {
        window.clearTimeout(crankTimerRef.current);
        crankTimerRef.current = null;
      }
      setEngineCranking(false);
      setEngineRunning(false);
      setDriving(false);
      triggerSound('ign_off', 'valve_click', { gain: 0.72, playbackRate: 0.85 });
      return;
    }

    setEngineCranking(true);
    playStarterCrankSound();
    crankTimerRef.current = window.setTimeout(() => {
      crankTimerRef.current = null;
      setEngineCranking(false);
      setEngineRunning(true);
    }, 1050);
  }, [engineCranking, engineRunning, onHaptic, playStarterCrankSound, triggerSound]);

  const handleToggleDrive = useCallback(() => {
    onHaptic(10);
    if (driving) {
      setDriving(false);
      return;
    }
    if (!engineRunning && !engineCranking) {
      setEngineCranking(true);
      playStarterCrankSound();
      crankTimerRef.current = window.setTimeout(() => {
        crankTimerRef.current = null;
        setEngineCranking(false);
        setEngineRunning(true);
        setDriving(true);
      }, 1050);
      return;
    }
    if (engineRunning) {
      setDriving(true);
    }
  }, [driving, engineCranking, engineRunning, onHaptic, playStarterCrankSound]);

  const handleSpeedDelta = useCallback(
    (delta: number) => {
      onHaptic(6);
      setTargetSpeedKmH((s) => Math.max(40, Math.min(MAX_CAMRY_SPEED_KMH, s + delta)));
    },
    [onHaptic]
  );

  const handleSetSpeedPreset = useCallback(
    (kmh: number) => {
      onHaptic(8);
      setTargetSpeedKmH(Math.max(40, Math.min(MAX_CAMRY_SPEED_KMH, kmh)));
    },
    [onHaptic]
  );

  const handleToggleHeadlights = useCallback(() => {
    onHaptic(8);
    setHeadlightsOn((h) => !h);
    triggerSound('lights', 'valve_click', { gain: 0.7 });
  }, [onHaptic, triggerSound]);

  const handleToggleStrobes = useCallback(() => {
    onHaptic(10);
    setStrobesOn((s) => !s);
    triggerSound('strobes', 'valve_click', { gain: 0.65 });
  }, [onHaptic, triggerSound]);

  const handleToggleHazard = useCallback(() => {
    onHaptic(10);
    setHazardOn((h) => !h);
  }, [onHaptic]);

  const handleToggleMute = useCallback(() => {
    setPnevmaMuted((m) => {
      if (!m) {
        audioRef.current?.stopAll();
        stopLiveCarAudio();
      }
      return !m;
    });
  }, [stopLiveCarAudio]);

  const frontHeight = Math.round((levels.fl + levels.fr) / 2);
  const rearHeight = Math.round((levels.rl + levels.rr) / 2);
  const avgPsi = Math.round(22 + ((levels.fl + levels.fr + levels.rl + levels.rr) / 4) * 1.18);
  const gearLabel = !engineRunning
    ? 'P'
    : currentSpeedKmH <= 2
      ? driving
        ? 'D1'
        : 'P'
      : currentSpeedKmH < 45
        ? 'D1'
        : currentSpeedKmH < 90
          ? 'D2'
          : currentSpeedKmH < 140
            ? 'D3'
            : currentSpeedKmH < 195
              ? 'D4'
              : currentSpeedKmH < 255
                ? 'D5'
                : 'D6';

  return {
    levels,
    frontHeight,
    rearHeight,
    avgPsi,
    gearLabel,
    statusLabel,
    setStatusLabel,
    backlightOn,
    setBacklightOn,
    pressedId,
    setPressedId,
    engineRunning,
    engineCranking,
    driving,
    targetSpeedKmH,
    currentSpeedKmH,
    headlightsOn,
    strobesOn,
    hazardOn,
    hazardBlinkPhase,
    pnevmaMuted,
    isScraping,
    mistPulse,
    animateCornersToward,
    triggerMist,
    triggerSound,
    releaseHoldSound,
    handleToggleEngine,
    handleToggleDrive,
    handleSpeedDelta,
    handleSetSpeedPreset,
    handleToggleHeadlights,
    handleToggleStrobes,
    handleToggleHazard,
    handleToggleMute,
  };
}

export type PnevmaVehicleController = ReturnType<typeof usePnevmaVehicle>;
