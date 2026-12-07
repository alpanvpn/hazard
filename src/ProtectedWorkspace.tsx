import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileAudio,
  Gauge,
  Power,
  Radio,
  SlidersHorizontal,
  Trash2,
  Waves,
  X,
} from 'lucide-react';
import {
  EngineSnapshot,
  PhraseId,
  SilverSpeaker,
  SirenAudioEngine,
  SirenMode,
} from './audio/sirenEngine';
import { AdminPanelModal } from './components/AdminPanelModal';
import { ElinaConsole } from './components/ElinaConsole';
import { GrachConsole } from './components/GrachConsole';
import { Hazard7007Console } from './components/Hazard7007Console';
import { HazardAlpanConsole } from './components/HazardAlpanConsole';
import { LiveHzReadout, LiveLedBar } from './components/LevelTelemetry';
import { CamryStage } from './components/CamryStage';
import { ManSettingsPanel } from './components/ManSettingsPanel';
import { PnevmaPanel } from './components/PnevmaConsole';
import { usePnevmaVehicle } from './hooks/usePnevmaVehicle';
import { PremiumShowcase } from './components/PremiumShowcase';
import { PWAInstallButton } from './components/PWAInstallButton';
import {
  BrandWatermark,
  DEFAULT_FLAGS,
  FLAG_OPTIONS,
  FlagId,
  RegionFlags,
  SingleFlagSvg,
  TelegramIcon,
} from './components/RegionFlags';
import { usePWAInstall } from './hooks/usePWAInstall';
import { useWakeLock } from './hooks/useWakeLock';
import {
  buildReferralLink,
  buildVipLaunchUrl,
  captureReferralParam,
  ensurePersistentUserId,
  getOrInitUserIdSync,
  getStoredVipState,
  registerAndSyncProfile,
  saveStoredVipState,
} from './lib/userProfile';
import {
  DEFAULT_MAN_CONFIG,
  type ManPresetConfig,
  SGU_LIST,
  SGU_SYSTEMS,
  type SguSystemId,
} from './types/sgu';

type TabId = 'siren' | 'modes' | 'pnevma' | 'settings';
type ManSirenBehavior = 'toggle' | 'hold';
type ManStandbyStyle = 'siren' | 'wolf';

const BOT_URL = 'https://t.me/AlpanVPNrobot?start=alpan';
const SUPPORT_TG_URL = 'https://t.me/aitral';
const ALPAN_CHANNEL_URL = 'https://t.me/alpanhazard';

const MODE_LABELS: Record<SirenMode, string> = {
  standby: 'STANDBY',
  hilo: 'HILO',
  yelp: 'YELP',
  wail: 'WAIL',
  pa: 'PA',
  radio: 'RADIO',
  phaser: 'PULSAR',
  melody: 'AUTO',
};

const ALT_MODE_MAP: Partial<Record<SirenMode, SirenMode>> = {
  hilo: 'yelp',
  wail: 'yelp',
  yelp: 'phaser',
  phaser: 'yelp',
  melody: 'yelp',
};

const DPS_PHRASES: { id: PhraseId; label: string; full: string }[] = [
  { id: 'obochina', label: 'К обочине!', full: 'К обочине прижимаемся!' },
  { id: 'vpravo_stop', label: 'Вправо, стоп!', full: 'Вправо прижимаемся, останавливаемся!' },
  { id: 'prizhatsa', label: 'Прижаться!', full: 'Вправо прижаться, остановиться!' },
  { id: 'ostanavlivaemsya', label: 'Остановка!', full: 'Останавливайся, разобьёшься!' },
  { id: 'strelyat', label: 'Стрелять!', full: 'Останавливаемся, стрелять будем!' },
];

const readCookie = (key: string): string | null => {
  try {
    const prefix = `${encodeURIComponent(key)}=`;
    for (const part of document.cookie.split(';')) {
      const trimmed = part.trim();
      if (trimmed.startsWith(prefix)) {
        return decodeURIComponent(trimmed.slice(prefix.length));
      }
    }
  } catch {
    // Ignore cookie errors
  }
  return null;
};

const writeCookie = (key: string, val: string): void => {
  try {
    document.cookie = `${encodeURIComponent(key)}=${encodeURIComponent(val)}; Max-Age=31536000; path=/; SameSite=Lax`;
  } catch {
    // Ignore cookie errors
  }
};

const storage = {
  get(key: string): string | null {
    try {
      const ls = window.localStorage.getItem(key);
      if (ls !== null) return ls;
    } catch {
      // Ignore storage restrictions
    }
    try {
      const ss = window.sessionStorage.getItem(key);
      if (ss !== null) return ss;
    } catch {
      // Ignore
    }
    return readCookie(key);
  },
  set(key: string, val: string): void {
    try {
      window.localStorage.setItem(key, val);
    } catch {
      // Ignore
    }
    try {
      window.sessionStorage.setItem(key, val);
    } catch {
      // Ignore
    }
    writeCookie(key, val);
  },
};

export interface ProtectedWorkspaceProps {
  isAdmin?: boolean;
  adminClaimRequired?: boolean;
  onAdminAuthSuccess?: () => void;
  onAdminLogout?: () => void;
}

const ScaledSguMirror: React.FC<{ baseWidth?: number; children: React.ReactNode }> = ({
  baseWidth = 360,
  children,
}) => {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.5);
  const [scaledHeight, setScaledHeight] = useState<number>(0);

  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    const recalc = () => {
      const w = outer.clientWidth;
      if (w <= 0) return;
      const nextScale = w / baseWidth;
      const innerH = inner.scrollHeight;
      setScale(nextScale);
      if (innerH > 0) {
        setScaledHeight(Math.ceil(innerH * nextScale));
      }
    };

    recalc();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(recalc);
    ro.observe(outer);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [baseWidth]);

  return (
    <div
      ref={outerRef}
      className="relative w-full overflow-hidden rounded-[18px]"
      style={{ height: scaledHeight > 0 ? `${scaledHeight}px` : 'auto' }}
    >
      <div
        ref={innerRef}
        style={{
          width: `${baseWidth}px`,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        {children}
      </div>
    </div>
  );
};

export default function ProtectedWorkspace({
  isAdmin = false,
  adminClaimRequired = false,
  onAdminAuthSuccess,
  onAdminLogout,
}: ProtectedWorkspaceProps) {
  // Persistent User Identity & Referral / VIP State (server-backed + local triple mirror)
  const [userId, setUserId] = useState<string>(() => getOrInitUserIdSync());
  const [referredBy, setReferredBy] = useState<string | null>(() =>
    captureReferralParam(getOrInitUserIdSync())
  );
  const [paidReferrals, setPaidReferrals] = useState<number>(() => getStoredVipState().paidReferrals);
  const [vipUnlocked, setVipUnlocked] = useState<boolean>(
    () => isAdmin || getStoredVipState().vipUnlocked
  );
  const [vipUrl, setVipUrl] = useState<string | null>(() => getStoredVipState().vipUrl);
  const [vipCode] = useState<string | null>(() => getStoredVipState().vipCode);

  const [copiedId, setCopiedId] = useState(false);
  const [copiedRefLink, setCopiedRefLink] = useState(false);

  const [adminModalOpen, setAdminModalOpen] = useState(false);

  // First-entry Telegram Channel + VPN link gate (required immediately upon entry)
  const [gateOpen, setGateOpen] = useState<boolean>(
    () => !isAdmin && storage.get('alpan_ok') !== '1' && !getStoredVipState().vipUnlocked
  );
  const [channelClicked, setChannelClicked] = useState<boolean>(() =>
    Boolean(storage.get('alpan_chan_ts'))
  );
  const [botClicked, setBotClicked] = useState<boolean>(() => Boolean(storage.get('alpan_bot_ts')));
  const [gateCountdown, setGateCountdown] = useState<number>(0);

  const [sguSystem, setSguSystem] = useState<SguSystemId>(() => {
    const saved = storage.get('alpan_sgu_v3') as SguSystemId | null;
    return saved && SGU_SYSTEMS[saved] ? saved : 'hazard';
  });

  const [activeTab, setActiveTab] = useState<TabId>('siren');

  const [volume, setVolume] = useState(1.0);
  const [fxBoost, setFxBoost] = useState(1.0);
  const [echoVal, setEchoVal] = useState(0);
  const [tunnelVal, setTunnelVal] = useState(0);
  const [toneVal, setToneVal] = useState(5800);

  const [manSiren, setManSiren] = useState<ManSirenBehavior>(() =>
    storage.get('alpan_man_mode') === 'toggle' ? 'toggle' : 'hold'
  );
  const [manStyle, setManStyle] = useState<ManStandbyStyle>(() =>
    storage.get('alpan_man_style') === 'wolf' ? 'wolf' : 'siren'
  );
  const [beepEnabled, setBeepEnabled] = useState<boolean>(
    () => storage.get('alpan_beep') !== '0'
  );
  const [hapticEnabled, setHapticEnabled] = useState<boolean>(
    () => storage.get('alpan_haptic') !== '0'
  );
  const [micDb, setMicDb] = useState<number>(() => {
    const saved = Number(storage.get('alpan_mic_db'));
    return Number.isFinite(saved) && saved >= 0 && saved <= 24 ? saved : 18;
  });
  // Default to 'ambient' so sirens and horns play freely over Telegram & background music
  const [bgMusicMode, setBgMusicMode] = useState<'ambient' | 'playback'>(() =>
    storage.get('alpan_session_v3') === 'playback' ? 'playback' : 'ambient'
  );

  const [enabledFlags, setEnabledFlags] = useState<FlagId[]>(() => {
    try {
      const raw = storage.get('alpan_flags');
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          const validIds = new Set(FLAG_OPTIONS.map((f) => f.id));
          const filtered = parsed.filter(
            (x): x is FlagId => typeof x === 'string' && validIds.has(x as FlagId)
          );
          if (filtered.length > 0) return filtered;
        }
      }
    } catch {
      // Ignore parse errors
    }
    return DEFAULT_FLAGS;
  });

  const [silverSpeaker, setSilverSpeaker] = useState<SilverSpeaker>(() => {
    const saved = storage.get('alpan_sound_profile');
    return saved === 'bell' || saved === 'mid' ? saved : 'hazard';
  });

  const [duckingEnabled, setDuckingEnabled] = useState<boolean>(
    () => storage.get('alpan_ducking') === '1'
  );
  const [hazardManSharp, setHazardManSharp] = useState<boolean>(
    () => storage.get('alpan_hazard_man_sharp') === '1'
  );
  const [manResponse, setManResponse] = useState<'sharp' | 'smooth'>(() =>
    storage.get('alpan_man_response') === 'smooth' ? 'smooth' : 'sharp'
  );

  const [manConfig, setManConfig] = useState<ManPresetConfig>(() => {
    try {
      const raw = storage.get('alpan_man_config_v2');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ManPresetConfig>;
        if (parsed && typeof parsed.presetId === 'string') {
          const steps =
            Array.isArray(parsed.steps) && parsed.steps.length >= 2
              ? parsed.steps.map((n) => Math.round(Math.max(300, Math.min(2500, Number(n) || 600))))
              : [...DEFAULT_MAN_CONFIG.steps];
          const isLegacyStd =
            parsed.presetId === 'standard' &&
            Number(parsed.fMin) === 400 &&
            Number(parsed.fMax) === 1550;
          return {
            presetId: parsed.presetId as ManPresetConfig['presetId'],
            fMin: isLegacyStd
              ? DEFAULT_MAN_CONFIG.fMin
              : Math.round(Math.max(300, Math.min(2200, Number(parsed.fMin) || DEFAULT_MAN_CONFIG.fMin))),
            fMax: isLegacyStd
              ? DEFAULT_MAN_CONFIG.fMax
              : Math.round(Math.max(350, Math.min(2500, Number(parsed.fMax) || DEFAULT_MAN_CONFIG.fMax))),
            speed: Math.max(0.5, Math.min(2.5, Number(parsed.speed) || 1)),
            steps: isLegacyStd ? [...DEFAULT_MAN_CONFIG.steps] : steps,
            transition: parsed.transition === 'step' ? 'step' : 'glide',
          };
        }
      }
    } catch {
      // Ignore parse errors
    }
    return { ...DEFAULT_MAN_CONFIG, steps: [...DEFAULT_MAN_CONFIG.steps] };
  });

  const [manPressed, setManPressed] = useState(false);
  const [pulsarPressed, setPulsarPressed] = useState(false);
  const [hornPressed, setHornPressed] = useState(false);
  const [pttPressed, setPttPressed] = useState(false);

  const [micWarningOpen, setMicWarningOpen] = useState(false);
  const [micConfirmed, setMicConfirmed] = useState<boolean>(
    () => storage.get('alpan_mic_ok') === '1'
  );
  const [micStatusMsg, setMicStatusMsg] = useState('');
  const [radioError, setRadioError] = useState('');

  const [engineSnap, setEngineSnap] = useState<EngineSnapshot>({
    powered: false,
    mode: 'standby',
    altActive: false,
    hz: 0,
    hornActive: false,
    wolfActive: false,
    pulsarActive: false,
    sounding: false,
    loadedCount: 0,
    totalCount: 21,
    audioState: 'uninitialized',
    sessionType: 'ambient',
    micOn: false,
    radioName: null,
    activePhrase: null,
  });

  const engineRef = useRef<SirenAudioEngine | null>(null);
  const telemetrySubsRef = useRef<Set<(hz: number, level: number) => void>>(new Set());
  const hornPointerRef = useRef<number | null>(null);
  const manPointerRef = useRef<number | null>(null);
  const pulsarPointerRef = useRef<number | null>(null);
  const pttPointerRef = useRef<number | null>(null);
  const micAuthPendingRef = useRef(false);
  const hapticLabelRef = useRef<HTMLLabelElement | null>(null);
  const radioInputRef = useRef<HTMLInputElement | null>(null);
  const settingsSectionRef = useRef<HTMLElement | null>(null);

  const wakeLock = useWakeLock();
  const pwaInstall = usePWAInstall();
  const sguSpec = SGU_SYSTEMS[sguSystem];

  const subscribeTelemetry = useCallback((fn: (hz: number, level: number) => void) => {
    telemetrySubsRef.current.add(fn);
    return () => {
      telemetrySubsRef.current.delete(fn);
    };
  }, []);

  // Triple-mirrored persistent User ID + Server Profile Registration / Sync
  useEffect(() => {
    let active = true;
    void ensurePersistentUserId(userId).then(async (persistentId) => {
      if (!active) return;
      const ref = captureReferralParam(persistentId);
      setReferredBy(ref);
      const synced = await registerAndSyncProfile(persistentId, ref);
      if (!active) return;
      setUserId(synced.userId);
      setPaidReferrals(synced.paidReferrals);
      if (synced.vipUnlocked) setVipUnlocked(true);
      if (synced.vipUrl) setVipUrl(synced.vipUrl);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (isAdmin && !vipUnlocked) {
      setVipUnlocked(true);
    }
  }, [isAdmin, vipUnlocked]);

  const triggerHaptic = useCallback(
    (pattern: number | number[] = 12) => {
      if (!hapticEnabled) return;
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(pattern);
        } else {
          hapticLabelRef.current?.click();
        }
      } catch {
        // Ignore on unsupported devices
      }
    },
    [hapticEnabled]
  );

  const pnevmaCtrl = usePnevmaVehicle({
    getEngine: () => engineRef.current,
    onHaptic: triggerHaptic,
  });

  useEffect(() => {
    const engine = new SirenAudioEngine(
      (snap) => setEngineSnap(snap),
      (hz, level) => {
        telemetrySubsRef.current.forEach((cb) => cb(hz, level));
      }
    );
    engine.setSessionType(bgMusicMode);
    engine.setSguSystem(sguSystem);
    engine.setManSiren(manSiren);
    engine.setManStyle(manStyle);
    engine.setManConfig(manConfig);
    engine.setBeepEnabled(beepEnabled);
    engine.setMicDb(micDb);
    engine.setVolume(volume);
    engine.setSilverSpeaker(silverSpeaker);
    engine.setHazardManSharp(hazardManSharp);
    engine.setManResponse(manResponse);
    engine.setDuckingEnabled(duckingEnabled);
    engineRef.current = engine;
    void engine.prefetchAll();
    return () => {
      void engine.stopAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    document.body.classList.toggle('gated', gateOpen);
  }, [gateOpen]);

  // First-entry Telegram Channel + VPN link gate (sync across returns)
  useEffect(() => {
    if (isAdmin) {
      setGateOpen(false);
      return;
    }

    const syncGateFromStorage = () => {
      if (storage.get('alpan_ok') === '1' || vipUnlocked) {
        setGateOpen(false);
        return true;
      }
      const chanTsRaw = storage.get('alpan_chan_ts');
      const botTsRaw = storage.get('alpan_bot_ts');
      if (chanTsRaw) setChannelClicked(true);
      if (botTsRaw) setBotClicked(true);
      if (chanTsRaw && botTsRaw) {
        const latestTs = Math.max(Number(chanTsRaw), Number(botTsRaw));
        const elapsed = Date.now() - latestTs;
        if (Number.isFinite(elapsed) && elapsed >= 3000) {
          storage.set('alpan_ok', '1');
          setGateOpen(false);
          return true;
        }
        setGateCountdown(Math.max(1, Math.ceil((3000 - Math.max(0, elapsed)) / 1000)));
      }
      return false;
    };

    if (!syncGateFromStorage()) {
      setGateOpen(true);
    }

    const onReturn = () => {
      if (document.visibilityState === 'visible') {
        syncGateFromStorage();
      }
    };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('pageshow', onReturn);
    window.addEventListener('focus', onReturn);

    return () => {
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('pageshow', onReturn);
      window.removeEventListener('focus', onReturn);
    };
  }, [isAdmin, vipUnlocked]);

  const isSirenSounding = useMemo(
    () =>
      engineSnap.powered &&
      (hornPressed ||
        engineSnap.hornActive ||
        engineSnap.sounding ||
        manPressed ||
        pulsarPressed ||
        engineSnap.pulsarActive ||
        engineSnap.wolfActive ||
        (engineSnap.mode !== 'standby' &&
          engineSnap.mode !== 'pa' &&
          engineSnap.mode !== 'radio')),
    [
      engineSnap.powered,
      engineSnap.mode,
      engineSnap.hornActive,
      engineSnap.sounding,
      engineSnap.pulsarActive,
      engineSnap.wolfActive,
      hornPressed,
      manPressed,
      pulsarPressed,
    ]
  );

  useEffect(() => {
    document.body.classList.toggle('siren-active', isSirenSounding);
  }, [isSirenSounding]);

  useEffect(() => {
    if (!channelClicked || !botClicked || gateCountdown <= 0) return;
    const t = window.setTimeout(() => setGateCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [channelClicked, botClicked, gateCountdown]);

  useEffect(() => {
    const releaseForPointer = (pointerId: number | null) => {
      if (hornPointerRef.current !== null && (pointerId === null || hornPointerRef.current === pointerId)) {
        hornPointerRef.current = null;
        setHornPressed(false);
        engineRef.current?.releaseHorn();
      }
      if (manPointerRef.current !== null && (pointerId === null || manPointerRef.current === pointerId)) {
        manPointerRef.current = null;
        setManPressed(false);
        engineRef.current?.releaseMan();
      }
      if (pulsarPointerRef.current !== null && (pointerId === null || pulsarPointerRef.current === pointerId)) {
        pulsarPointerRef.current = null;
        setPulsarPressed(false);
        engineRef.current?.releasePulsar();
      }
      if (pttPointerRef.current !== null && (pointerId === null || pttPointerRef.current === pointerId)) {
        if (pointerId === null && micAuthPendingRef.current) return;
        pttPointerRef.current = null;
        setPttPressed(false);
        engineRef.current?.stopMic();
      }
    };
    const onPointerRelease = (e: PointerEvent) => releaseForPointer(e.pointerId);
    const onWindowBlur = () => releaseForPointer(null);
    window.addEventListener('pointerup', onPointerRelease);
    window.addEventListener('pointercancel', onPointerRelease);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('pointerup', onPointerRelease);
      window.removeEventListener('pointercancel', onPointerRelease);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, []);

  const scrollPageToTop = useCallback(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    });
  }, []);

  const handleChannelClick = () => {
    storage.set('alpan_chan_ts', String(Date.now()));
    setChannelClicked(true);
    if (botClicked) {
      setGateCountdown(3);
    }
  };

  const handleBotClick = () => {
    storage.set('alpan_bot_ts', String(Date.now()));
    setBotClicked(true);
    if (channelClicked) {
      setGateCountdown(3);
    }
  };

  const handleEnterApp = async () => {
    if (!channelClicked || !botClicked) return;
    storage.set('alpan_ok', '1');
    setGateOpen(false);
    triggerHaptic(14);
    await engineRef.current?.ensureStarted();
    await wakeLock.requestLock();
  };

  const goToSettings = useCallback(() => {
    triggerHaptic(8);
    setActiveTab('settings');
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      scrollPageToTop();
    } else {
      window.requestAnimationFrame(() => {
        settingsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }, [scrollPageToTop, triggerHaptic]);

  const handleCopyUserId = async () => {
    try {
      await navigator.clipboard?.writeText(userId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 2200);
    } catch {
      setCopiedId(false);
    }
  };

  const handleCopyReferralLink = async () => {
    try {
      const link = buildReferralLink(userId);
      await navigator.clipboard?.writeText(link);
      setCopiedRefLink(true);
      window.setTimeout(() => setCopiedRefLink(false), 2400);
    } catch {
      setCopiedRefLink(false);
    }
  };

  const handleSelectSguSystem = (id: SguSystemId) => {
    triggerHaptic(14);
    setSguSystem(id);
    storage.set('alpan_sgu_v3', id);
    engineRef.current?.setSguSystem(id);
    if (engineSnap.powered && engineSnap.mode !== 'standby') {
      void engineRef.current?.setMode('standby');
    } else {
      engineRef.current?.playClick(true);
    }
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setActiveTab('siren');
    }
    scrollPageToTop();
  };

  const handleTogglePower = () => {
    const next = !engineSnap.powered;
    triggerHaptic(16);
    void engineRef.current?.setPower(next);
    if (next) {
      void wakeLock.requestLock();
    }
  };

  const handleSelectMode = (mode: SirenMode) => {
    triggerHaptic(10);
    void engineRef.current?.setMode(mode);
  };

  const handleVolumeChange = (v: number) => {
    setVolume(v);
    engineRef.current?.setVolume(v);
    if (v <= 0.02 && engineSnap.powered) {
      void engineRef.current?.setPower(false);
    } else if (v > 0.05 && !engineSnap.powered) {
      void engineRef.current?.setPower(true);
    }
  };

  const handleSpeakerChange = (next: SilverSpeaker) => {
    triggerHaptic(8);
    setSilverSpeaker(next);
    storage.set('alpan_sound_profile', next);
    engineRef.current?.setSilverSpeaker(next);
  };

  const handleHazardManSharpChange = (sharp: boolean) => {
    triggerHaptic(8);
    setHazardManSharp(sharp);
    storage.set('alpan_hazard_man_sharp', sharp ? '1' : '0');
    engineRef.current?.setHazardManSharp(sharp);
  };

  const onManDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    manPointerRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    setManPressed(true);
    triggerHaptic(12);
    void engineRef.current?.pressMan();
  };

  const onManUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (manPointerRef.current !== e.pointerId && manPointerRef.current !== null) return;
    manPointerRef.current = null;
    setManPressed(false);
    engineRef.current?.releaseMan();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  const onHornDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    hornPointerRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    setHornPressed(true);
    triggerHaptic(15);
    void engineRef.current?.pressHorn();
  };

  const onHornUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (hornPointerRef.current !== e.pointerId && hornPointerRef.current !== null) return;
    hornPointerRef.current = null;
    setHornPressed(false);
    engineRef.current?.releaseHorn();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  const onPulsarDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    pulsarPointerRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    setPulsarPressed(true);
    triggerHaptic(12);
    void engineRef.current?.pressPulsar();
  };

  const onPulsarUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (pulsarPointerRef.current !== e.pointerId && pulsarPointerRef.current !== null) return;
    pulsarPointerRef.current = null;
    setPulsarPressed(false);
    engineRef.current?.releasePulsar();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  const onPttDown = async (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    setMicStatusMsg('');
    if (!micConfirmed) {
      setMicWarningOpen(true);
      return;
    }
    pttPointerRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    setPttPressed(true);
    triggerHaptic(12);
    micAuthPendingRef.current = true;
    const ok = await engineRef.current?.startMic();
    micAuthPendingRef.current = false;
    if (!ok) {
      pttPointerRef.current = null;
      setPttPressed(false);
      setMicStatusMsg(engineRef.current?.lastMicError || 'Нет доступа к микрофону.');
    }
  };

  const onPttUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (pttPointerRef.current !== e.pointerId && pttPointerRef.current !== null) return;
    pttPointerRef.current = null;
    setPttPressed(false);
    engineRef.current?.stopMic();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  const handleStopAll = () => {
    hornPointerRef.current = null;
    manPointerRef.current = null;
    pulsarPointerRef.current = null;
    pttPointerRef.current = null;
    setHornPressed(false);
    setManPressed(false);
    setPulsarPressed(false);
    setPttPressed(false);
    triggerHaptic([18, 28, 18]);
    void engineRef.current?.stopAll();
  };

  const handleToggleFlag = (id: FlagId) => {
    triggerHaptic(8);
    setEnabledFlags((prev) => {
      const next = prev.includes(id)
        ? prev.length > 1
          ? prev.filter((f) => f !== id)
          : prev
        : [...prev, id];
      storage.set('alpan_flags', JSON.stringify(next));
      return next;
    });
  };

  const handleSelectSingleFlag = (id: FlagId) => {
    triggerHaptic(10);
    const next: FlagId[] = [id];
    setEnabledFlags(next);
    storage.set('alpan_flags', JSON.stringify(next));
  };

  const handleSelectAllFlags = () => {
    triggerHaptic(10);
    const allIds = FLAG_OPTIONS.map((f) => f.id);
    setEnabledFlags(allIds);
    storage.set('alpan_flags', JSON.stringify(allIds));
  };

  const handleRadioFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRadioError('');
    try {
      await engineRef.current?.loadRadioFile(file);
    } catch {
      setRadioError('Не удалось открыть аудиофайл.');
    } finally {
      e.target.value = '';
    }
  };

  const activePhraseMeta = useMemo(
    () => DPS_PHRASES.find((p) => p.id === engineSnap.activePhrase) ?? null,
    [engineSnap.activePhrase]
  );

  const handleManConfigChange = (next: ManPresetConfig) => {
    setManConfig(next);
    storage.set('alpan_man_config_v2', JSON.stringify(next));
    engineRef.current?.setManConfig(next);
  };

  const handleManSirenChange = (next: ManSirenBehavior) => {
    setManSiren(next);
    storage.set('alpan_man_mode', next);
    engineRef.current?.setManSiren(next);
    triggerHaptic(8);
  };

  const handleManStyleChange = (next: ManStandbyStyle) => {
    setManStyle(next);
    storage.set('alpan_man_style', next);
    engineRef.current?.setManStyle(next);
    triggerHaptic(8);
  };

  const handleManResponseChange = (next: 'sharp' | 'smooth') => {
    setManResponse(next);
    storage.set('alpan_man_response', next);
    engineRef.current?.setManResponse(next);
    triggerHaptic(8);
  };

  const altTargetMode = useMemo(() => ALT_MODE_MAP[engineSnap.mode], [engineSnap.mode]);
  const displayStatus = useMemo(() => {
    if (!engineSnap.powered) {
      return { title: 'Выключено', subtitle: sguSpec.shortName };
    }
    if (hornPressed || engineSnap.hornActive) {
      return { title: sguSpec.hornLabel, subtitle: sguSpec.shortName };
    }
    if (pulsarPressed || engineSnap.pulsarActive) {
      return { title: 'PULSAR', subtitle: sguSpec.shortName };
    }
    if (engineSnap.wolfActive) {
      return { title: 'ВОЛК', subtitle: sguSpec.shortName };
    }
    if (pttPressed) {
      return { title: 'PTT · Микрофон', subtitle: 'Громкая связь' };
    }
    if (engineSnap.mode === 'pa') {
      return {
        title: manPressed ? 'MANUAL' : 'PA',
        subtitle: manPressed ? `${sguSpec.manLabel} · Ручная` : sguSpec.shortName,
      };
    }
    if (engineSnap.altActive && altTargetMode) {
      return { title: MODE_LABELS[altTargetMode], subtitle: `${sguSpec.manLabel} · Смена` };
    }
    if (manPressed && (engineSnap.mode === 'standby' || engineSnap.mode === 'radio')) {
      return {
        title: 'MANUAL',
        subtitle: `${sguSpec.shortName} · ${sguSpec.manLabel}`,
      };
    }
    if (activePhraseMeta && engineSnap.mode === 'standby') {
      return { title: 'Голос СГУ', subtitle: activePhraseMeta.label };
    }
    if (engineSnap.mode === 'radio') {
      return { title: 'RADIO', subtitle: engineSnap.radioName || sguSpec.shortName };
    }
    const foundLabel =
      sguSpec.modes.find((x) => x.mode === engineSnap.mode)?.label || MODE_LABELS[engineSnap.mode];
    return {
      title: foundLabel,
      subtitle:
        engineSnap.mode === 'standby'
          ? `${sguSpec.shortName} · Готов`
          : `${sguSpec.shortName} · Активно`,
    };
  }, [
    engineSnap,
    hornPressed,
    pulsarPressed,
    manPressed,
    pttPressed,
    altTargetMode,
    activePhraseMeta,
    sguSpec,
  ]);

  const vipLaunchUrl = useMemo(
    () => buildVipLaunchUrl(vipUrl, userId, vipCode),
    [vipUrl, userId, vipCode]
  );

  const renderHazard7007Console = (opts?: { compact?: boolean }) => (
    <Hazard7007Console
      powered={engineSnap.powered}
      sounding={engineSnap.sounding}
      mode={engineSnap.mode}
      altActive={engineSnap.altActive}
      pulsarActive={engineSnap.pulsarActive}
      wolfActive={engineSnap.wolfActive}
      volume={volume}
      radioName={engineSnap.radioName}
      manPressed={manPressed}
      hornPressed={hornPressed}
      hornActive={engineSnap.hornActive}
      pttPressed={pttPressed}
      speaker={silverSpeaker}
      manSharp={hazardManSharp}
      flags={enabledFlags}
      compact={opts?.compact ?? false}
      onVolumeChange={handleVolumeChange}
      onSelectMode={handleSelectMode}
      onManDown={onManDown}
      onManUp={onManUp}
      onHornDown={onHornDown}
      onHornUp={onHornUp}
      onPttDown={(e) => void onPttDown(e)}
      onPttUp={onPttUp}
      onSpeakerChange={handleSpeakerChange}
      onManSharpChange={handleHazardManSharpChange}
      onPickRadioFile={() => radioInputRef.current?.click()}
    />
  );

  const renderActiveSguConsole = () => {
    if (sguSystem === 'hazard_alpan') {
      return (
        <HazardAlpanConsole
          powered={engineSnap.powered}
          sounding={engineSnap.sounding}
          mode={engineSnap.mode}
          altActive={engineSnap.altActive}
          altTargetMode={altTargetMode}
          pulsarActive={engineSnap.pulsarActive}
          wolfActive={engineSnap.wolfActive}
          volume={volume}
          radioName={engineSnap.radioName}
          manStyle={manStyle}
          manPressed={manPressed}
          hornPressed={hornPressed}
          hornActive={engineSnap.hornActive}
          pulsarPressed={pulsarPressed}
          pttPressed={pttPressed}
          flags={enabledFlags}
          onVolumeChange={handleVolumeChange}
          onSelectMode={handleSelectMode}
          onToggleManStyle={() =>
            handleManStyleChange(manStyle === 'wolf' ? 'siren' : 'wolf')
          }
          onManDown={onManDown}
          onManUp={onManUp}
          onHornDown={onHornDown}
          onHornUp={onHornUp}
          onPulsarDown={onPulsarDown}
          onPulsarUp={onPulsarUp}
          onPttDown={(e) => void onPttDown(e)}
          onPttUp={onPttUp}
          onOpenSettings={goToSettings}
          onPickRadioFile={() => radioInputRef.current?.click()}
        />
      );
    }
    if (sguSystem === 'elina') {
      return (
        <ElinaConsole
          powered={engineSnap.powered}
          sounding={engineSnap.sounding}
          mode={engineSnap.mode}
          altActive={engineSnap.altActive}
          wolfActive={engineSnap.wolfActive}
          pulsarActive={engineSnap.pulsarActive}
          volume={volume}
          radioName={engineSnap.radioName}
          manPressed={manPressed}
          hornPressed={hornPressed}
          hornActive={engineSnap.hornActive}
          pulsarPressed={pulsarPressed}
          pttPressed={pttPressed}
          flags={enabledFlags}
          onVolumeChange={handleVolumeChange}
          onSelectMode={handleSelectMode}
          onManDown={onManDown}
          onManUp={onManUp}
          onHornDown={onHornDown}
          onHornUp={onHornUp}
          onPulsarDown={onPulsarDown}
          onPulsarUp={onPulsarUp}
          onTriggerWolf={() => {
            triggerHaptic(14);
            void engineRef.current?.triggerWolfHotkey();
          }}
          onPttDown={(e) => void onPttDown(e)}
          onPttUp={onPttUp}
          onPickRadioFile={() => radioInputRef.current?.click()}
        />
      );
    }
    if (sguSystem === 'grach') {
      return (
        <GrachConsole
          powered={engineSnap.powered}
          sounding={engineSnap.sounding}
          mode={engineSnap.mode}
          altActive={engineSnap.altActive}
          pulsarActive={engineSnap.pulsarActive}
          volume={volume}
          radioName={engineSnap.radioName}
          manPressed={manPressed}
          hornPressed={hornPressed}
          hornActive={engineSnap.hornActive}
          pulsarPressed={pulsarPressed}
          pttPressed={pttPressed}
          flags={enabledFlags}
          onVolumeChange={handleVolumeChange}
          onSelectMode={handleSelectMode}
          onManDown={onManDown}
          onManUp={onManUp}
          onHornDown={onHornDown}
          onHornUp={onHornUp}
          onPulsarDown={onPulsarDown}
          onPulsarUp={onPulsarUp}
          onPttDown={(e) => void onPttDown(e)}
          onPttUp={onPttUp}
          onPickRadioFile={() => radioInputRef.current?.click()}
        />
      );
    }
    return renderHazard7007Console();
  };

  return (
    <>
      <input
        id="alpan-haptic-sw"
        type="checkbox"
        // @ts-expect-error Safari 18+ native switch attribute
        switch=""
        className="sr-only"
        aria-hidden="true"
        tabIndex={-1}
        readOnly
      />
      <label ref={hapticLabelRef} htmlFor="alpan-haptic-sw" className="sr-only" aria-hidden="true" />

      {/* Permanent hidden RADIO audio picker */}
      <input
        ref={radioInputRef}
        type="file"
        accept="audio/*"
        onChange={(e) => void handleRadioFileSelect(e)}
        className="hidden"
      />

      <div className="bg-mesh" aria-hidden="true" />

      {/* Main Application Shell */}
      <div
        id="app-shell"
        data-sgu={sguSystem}
        className="relative z-10 min-h-dvh mx-auto w-full max-w-6xl px-2.5 sm:px-6 pt-[calc(env(safe-area-inset-top)+14px)] pb-[calc(92px+env(safe-area-inset-bottom))] lg:pb-10"
      >
        {/* Expressive Glass Header */}
        <header className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-4 gap-y-2 mb-5 pb-4 border-b border-white/10">
          <div className="order-1 min-w-0 flex items-center gap-2 shrink-0">
            <h1 className="font-display text-lg sm:text-2xl font-semibold text-white whitespace-nowrap truncate flex items-baseline gap-2">
              <span>{sguSpec.brandBottom}</span>
              <span className="font-hardware text-[var(--acc)]">{sguSpec.modelCode}</span>
            </h1>
          </div>

          <div className="order-3 sm:order-2 w-full sm:w-auto sm:flex-1 flex justify-start sm:justify-center min-w-0 sm:px-2 overflow-hidden">
            <RegionFlags compact flags={enabledFlags} />
          </div>

          <div className="order-2 sm:order-3 flex items-center gap-2 shrink-0">
            <PWAInstallButton />

            <button
              type="button"
              onClick={handleTogglePower}
              aria-label={engineSnap.powered ? 'Выключить питание' : 'Включить питание'}
              aria-pressed={engineSnap.powered}
              className={`min-w-[42px] min-h-[42px] rounded-full border flex items-center justify-center cursor-pointer active:scale-95 transition-all shrink-0 ${
                engineSnap.powered
                  ? 'border-[var(--acc-border)] bg-[var(--acc-soft)] text-[var(--acc)]'
                  : 'border-white/15 bg-white/[0.04] text-[var(--dim)] hover:text-white'
              }`}
            >
              <Power className="w-4 h-4 stroke-[2]" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={goToSettings}
              aria-label="Открыть настройки и профиль"
              className="btn-secondary !min-h-[42px] !px-3.5"
            >
              <SlidersHorizontal className="w-4 h-4 text-[var(--acc)]" aria-hidden="true" />
              <span className="hidden sm:inline">Настройки</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => setAdminModalOpen(true)}
                aria-label="Админ-панель"
                className="btn-secondary !min-h-[42px] !px-3.5 text-[var(--acc)]"
              >
                <span className="text-xs">Админ</span>
              </button>
            )}
          </div>
        </header>

        {/* Desktop Cockpit: Top Camry Stage + Equal-Sized Twin Remotes Side-by-Side (Left = Active SGU, Right = Pnevma) */}
        <div className="hidden lg:block space-y-5 mb-8">
          <CamryStage ctrl={pnevmaCtrl} />

          <div className="grid grid-cols-2 gap-6 items-stretch max-w-[920px] mx-auto">
            {/* Left Half: Active SGU Console (Matched Width & Height) */}
            <div className="flex flex-col gap-3 h-full">
              <div className="instrument-lcd px-4 py-3 flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <p className="text-[11px] uppercase tracking-[0.12em] text-[var(--dim)] truncate flex items-center gap-2 m-0">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        engineSnap.powered ? 'bg-[var(--acc)]' : 'bg-white/25'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      {activePhraseMeta ? `Голос · ${activePhraseMeta.label}` : displayStatus.subtitle}
                    </span>
                  </p>
                  <div className="flex items-baseline gap-2.5 mt-1">
                    <span className="font-hardware text-lg sm:text-xl tracking-tight text-white truncate">
                      {displayStatus.title}
                    </span>
                    <LiveHzReadout powered={engineSnap.powered} subscribe={subscribeTelemetry} />
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <LiveLedBar
                    powered={engineSnap.powered}
                    volume={volume}
                    subscribe={subscribeTelemetry}
                  />
                  <span className="mono-nums text-[11px] font-light text-[var(--dim)] block mt-1">
                    {engineSnap.powered ? `${Math.round(volume * 100)}%` : 'OFF'}
                  </span>
                </div>
              </div>

              <div className="panel-surface p-4 flex-1 flex flex-col justify-between gap-3">
                <div className="w-full max-w-[390px] mx-auto my-auto">
                  <ScaledSguMirror baseWidth={400}>
                    {sguSystem === 'elina' || sguSystem === 'hazard'
                      ? renderHazard7007Console({ compact: true })
                      : renderActiveSguConsole()}
                  </ScaledSguMirror>
                </div>

                <button
                  type="button"
                  onClick={handleStopAll}
                  className="btn-secondary w-full !min-h-[40px] text-xs uppercase tracking-[0.14em]"
                >
                  Стоп всё
                </button>
              </div>
            </div>

            {/* Right Half: Original 17-Button Air Suspension Remote (Same Top/Bottom Level & Proportions) */}
            <div className="flex flex-col h-full">
              <PnevmaPanel ctrl={pnevmaCtrl} onHaptic={triggerHaptic} cockpit hideTelemetry />
            </div>
          </div>
        </div>

        {/* Workspace Columns Below Cockpit (On Mobile, renders active Tab view) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-7 items-start">
          {/* Left Column / Mobile Tab 1 ('siren'): Active SGU + DPS Voice + Free SGUs + Premium Showcase */}
          <section
            aria-label="Пульт сирены"
            className={activeTab === 'siren' ? 'block space-y-6' : 'hidden lg:block space-y-6'}
          >
            {/* Mobile-only Active SGU + LCD + Stop All (on Desktop rendered inside Twin Cockpit above) */}
            <div className="lg:hidden space-y-4">
              {sguSystem !== 'hazard_alpan' && (
                <div className="instrument-lcd px-4 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--dim)] truncate flex items-center gap-2 m-0">
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          engineSnap.powered ? 'bg-[var(--acc)]' : 'bg-white/25'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        {activePhraseMeta ? `Голос · ${activePhraseMeta.label}` : displayStatus.subtitle}
                      </span>
                    </p>
                    <div className="flex items-baseline gap-3 mt-1">
                      <span className="font-hardware text-2xl tracking-tight text-white truncate">
                        {displayStatus.title}
                      </span>
                      <LiveHzReadout powered={engineSnap.powered} subscribe={subscribeTelemetry} />
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <LiveLedBar
                      powered={engineSnap.powered}
                      volume={volume}
                      subscribe={subscribeTelemetry}
                    />
                    <span className="mono-nums text-xs font-light text-[var(--dim)] block mt-1.5">
                      {engineSnap.powered ? `${Math.round(volume * 100)}%` : 'OFF'}
                    </span>
                  </div>
                </div>
              )}

              {renderActiveSguConsole()}

              <button
                type="button"
                onClick={handleStopAll}
                className="btn-secondary w-full !min-h-[46px] text-xs uppercase tracking-[0.14em]"
              >
                Стоп всё
              </button>
            </div>

            {micStatusMsg && (
              <div className="panel-surface flex items-center justify-between gap-3 px-4 py-3 text-xs text-[var(--acc)]">
                <span>{micStatusMsg}</span>
                <button
                  type="button"
                  onClick={() => setMicStatusMsg('')}
                  aria-label="Скрыть уведомление о микрофоне"
                  className="text-[var(--dim)] hover:text-white shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Officer Megaphone Phrases */}
            <div className="panel-surface p-5 sm:p-6 space-y-4">
              <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">
                Голос ДПС · поверх сирены
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {DPS_PHRASES.map((phrase, idx) => {
                  const active = engineSnap.activePhrase === phrase.id;
                  const isLast = idx === DPS_PHRASES.length - 1;
                  return (
                    <button
                      key={phrase.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic(10);
                        void engineRef.current?.playPhrase(phrase.id);
                      }}
                      aria-label={phrase.full}
                      aria-pressed={active}
                      className={`siren-btn min-h-[44px] px-3 py-2 text-[13px] whitespace-nowrap truncate ${
                        isLast ? 'col-span-2 sm:col-span-1' : ''
                      } ${active ? 'horn-active' : ''}`}
                    >
                      {phrase.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Free 4 SGU Selector (Desktop Left Column / Mobile Modes Tab below) */}
            <div className="hidden lg:block space-y-4">
              <div className="flex items-baseline justify-between gap-2 px-1">
                <h2 className="font-display text-xl sm:text-2xl font-medium text-white tracking-tight">
                  Бесплатные СГУ
                </h2>
                <span className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">
                  4 пульта
                </span>
              </div>

              <div className="panel-surface p-5 sm:p-6 space-y-4">
                <p className="text-[13.5px] text-[var(--dim)] leading-relaxed m-0">
                  Работают сразу. Выбери пульт — появится сверху слева рядом с пневмой. Сейчас активен{' '}
                  <span className="font-medium text-white">{sguSpec.name}</span>.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {SGU_LIST.map((sys) => {
                    const selected = sguSystem === sys.id;
                    return (
                      <button
                        key={sys.id}
                        type="button"
                        onClick={() => handleSelectSguSystem(sys.id)}
                        aria-pressed={selected}
                        className={`siren-btn text-left p-4 flex flex-col justify-between gap-1.5 ${
                          selected ? 'active' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 w-full">
                          <span className="font-hardware text-sm text-white truncate">{sys.name}</span>
                          {selected && (
                            <span className="text-[10.5px] uppercase tracking-[0.12em] text-[var(--acc)] shrink-0">
                              Активен
                            </span>
                          )}
                        </div>
                        <span className="text-xs font-normal text-[var(--dim)] leading-snug">
                          {sys.tagline}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Locked Premium SGUs Showcase */}
            <PremiumShowcase
              compact
              userId={userId}
              paidReferrals={paidReferrals}
              vipUnlocked={vipUnlocked}
              vipUrl={vipLaunchUrl}
              onGoToSettings={goToSettings}
            />
          </section>

          {/* Right Column on Desktop / Tabbed Views on Mobile */}
          <div className="space-y-7">
            {/* Mobile Tab 3 ('pnevma'): Camry Top -> Equal-Sized Left Active SGU + Right Real Pnevma */}
            <section
              aria-label="Пневмоподвеска"
              className={activeTab === 'pnevma' ? 'lg:hidden block space-y-3' : 'hidden'}
            >
              <CamryStage ctrl={pnevmaCtrl} />
              <div className="grid grid-cols-2 gap-2 items-stretch">
                <div className="panel-surface p-2 flex flex-col justify-center gap-2.5 min-w-0">
                  <div className="w-full">
                    <ScaledSguMirror baseWidth={330}>
                      {renderHazard7007Console({ compact: true })}
                    </ScaledSguMirror>
                  </div>
                  <button
                    type="button"
                    onClick={handleStopAll}
                    className="btn-secondary w-full !min-h-[34px] text-[10px] uppercase tracking-[0.12em]"
                  >
                    Стоп всё
                  </button>
                </div>
                <div className="min-w-0 flex flex-col">
                  <PnevmaPanel
                    ctrl={pnevmaCtrl}
                    onHaptic={triggerHaptic}
                    compact
                    cockpit
                    hideTelemetry
                  />
                </div>
              </div>
            </section>

            {/* Mobile Tab 2 ('modes'): 4 Free SGUs + Locked Premium Showcase */}
            <section
              aria-label="Выбор системы СГУ"
              className={activeTab === 'modes' ? 'lg:hidden block space-y-5' : 'hidden'}
            >
              <div className="flex items-baseline justify-between gap-2 px-1">
                <h2 className="font-display text-xl sm:text-2xl font-medium text-white tracking-tight">
                  Бесплатные СГУ
                </h2>
                <span className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">
                  4 пульта
                </span>
              </div>

              <div className="panel-surface p-5 sm:p-6 space-y-5">
                <p className="text-[13.5px] text-[var(--dim)] leading-relaxed">
                  Работают сразу. Выбери пульт — откроется сверху экрана. Сейчас активен{' '}
                  <span className="font-medium text-white">{sguSpec.name}</span>.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {SGU_LIST.map((sys) => {
                    const selected = sguSystem === sys.id;
                    return (
                      <button
                        key={sys.id}
                        type="button"
                        onClick={() => handleSelectSguSystem(sys.id)}
                        aria-pressed={selected}
                        className={`siren-btn text-left p-4 flex flex-col justify-between gap-1.5 ${
                          selected ? 'active' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 w-full">
                          <span className="font-hardware text-sm text-white truncate">{sys.name}</span>
                          {selected && (
                            <span className="text-[10.5px] uppercase tracking-[0.12em] text-[var(--acc)] shrink-0">
                              Активен
                            </span>
                          )}
                        </div>
                        <span className="text-xs font-normal text-[var(--dim)] leading-snug">
                          {sys.tagline}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('siren');
                    scrollPageToTop();
                  }}
                  className="btn-primary w-full"
                >
                  <span>Открыть пульт {sguSpec.shortName}</span>
                  <span aria-hidden="true">↗</span>
                </button>
              </div>

              <PremiumShowcase
                userId={userId}
                paidReferrals={paidReferrals}
                vipUnlocked={vipUnlocked}
                vipUrl={vipLaunchUrl}
                onGoToSettings={goToSettings}
              />
            </section>

            {/* Tab 4 / Desktop Right Column: Настройки · Профиль и звук */}
            <section
              ref={settingsSectionRef}
              aria-label="Настройки, профиль и звук"
              className={activeTab === 'settings' ? 'block space-y-6' : 'hidden lg:block space-y-6'}
            >
              <div className="flex items-baseline justify-between gap-2 px-1">
                <h2 className="font-display text-xl sm:text-2xl font-medium text-white tracking-tight">
                  Настройки
                </h2>
                <span className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">
                  Профиль и звук
                </span>
              </div>

              {/* Card 1: Твой ID */}
              <div className="panel-surface p-6 space-y-5">
                <h3 className="font-display text-[15px] font-medium text-white m-0">Твой ID</h3>

                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <p className="font-display mono-nums text-[28px] sm:text-[30px] font-light text-white tracking-[0.06em] select-all m-0">
                    {userId}
                  </p>
                  <span className="text-xs text-[var(--acc)]">
                    {vipUnlocked ? 'Премиум' : 'Базовый'}
                  </span>
                </div>

                {referredBy && (
                  <p className="text-xs text-[var(--dim)] m-0">
                    Пригласил: <span className="mono-nums text-white">{referredBy}</span>
                  </p>
                )}

                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleCopyUserId()}
                    className="btn-secondary flex-1 min-w-[140px]"
                  >
                    {copiedId ? 'Скопировано' : 'Скопировать'}
                  </button>
                  <a
                    href={SUPPORT_TG_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary flex-1 min-w-[160px]"
                  >
                    Отправить админу
                  </a>
                </div>
              </div>

              {/* Card 2: Rich Red-Gold Премиум СГУ Showcase + Referral Link Copy */}
              <PremiumShowcase
                inSettings
                compact
                userId={userId}
                paidReferrals={paidReferrals}
                vipUnlocked={vipUnlocked}
                vipUrl={vipLaunchUrl}
                onGoToSettings={goToSettings}
                onCopyReferralLink={() => void handleCopyReferralLink()}
                copiedRefLink={copiedRefLink}
              />

              {/* Direct Inline MAN, RADIO Track & Hazard Response */}
              <div className="panel-surface p-6 space-y-6">
                <div className="space-y-3">
                  <div>
                    <h3 className="text-base font-medium text-white m-0">Характер MAN на Hazard</h3>
                    <p className="text-xs text-[var(--dim)] mt-1 m-0">
                      Для Premier Hazard 7007 и HAZARD ALPAN
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleHazardManSharpChange(false)}
                      aria-pressed={!hazardManSharp}
                      className={`siren-btn py-2.5 px-3 text-xs leading-tight ${
                        !hazardManSharp ? 'active' : ''
                      }`}
                    >
                      <span className="block font-medium">Оригинал</span>
                      <span className="block text-[11px] font-normal text-[var(--dim)] mt-0.5">
                        540→1760 Гц · плавный спад
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleHazardManSharpChange(true)}
                      aria-pressed={hazardManSharp}
                      className={`siren-btn py-2.5 px-3 text-xs leading-tight ${
                        hazardManSharp ? 'active' : ''
                      }`}
                    >
                      <span className="block font-medium">Аналог</span>
                      <span className="block text-[11px] font-normal text-[var(--dim)] mt-0.5">
                        От 350 Гц · перегруз и инерция
                      </span>
                    </button>
                  </div>
                </div>

                {/* Custom RADIO Track */}
                <div className="space-y-2.5 pt-4 border-t border-white/10">
                  <h3 className="text-base font-medium text-white m-0">Своя музыка в RADIO</h3>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => radioInputRef.current?.click()}
                      className="btn-secondary flex-1 min-w-0"
                    >
                      <FileAudio className="w-4 h-4 shrink-0 text-[var(--acc)]" aria-hidden="true" />
                      <span className="truncate">
                        {engineSnap.radioName ? engineSnap.radioName : 'Выбрать трек'}
                      </span>
                    </button>
                    {engineSnap.radioName && (
                      <button
                        type="button"
                        onClick={() => engineRef.current?.clearRadioFile()}
                        aria-label="Убрать трек RADIO"
                        className="btn-secondary !px-3.5 shrink-0"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  {radioError && <p className="text-xs text-[var(--acc)] m-0">{radioError}</p>}
                </div>

                {/* Direct Inline MAN Frequency Presets & Tuning */}
                <ManSettingsPanel
                  manConfig={manConfig}
                  manSiren={manSiren}
                  manStyle={manStyle}
                  manResponse={manResponse}
                  sguSystem={sguSystem}
                  onChangeConfig={handleManConfigChange}
                  onChangeManSiren={handleManSirenChange}
                  onChangeManStyle={handleManStyleChange}
                  onChangeManResponse={handleManResponseChange}
                />
              </div>

              {/* Acoustic FX & Power Amplifier + Mic Gain */}
              <div className="panel-surface p-6 space-y-5">
                <h3 className="text-base font-medium text-white m-0">Усиление и эффекты</h3>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--dim)]">Усиление мощности</span>
                    <span className="mono-nums font-medium text-[var(--acc)]">
                      {fxBoost >= 2.48 ? 'Макс (250%)' : `${Math.round(fxBoost * 100)}%`}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min={100}
                      max={250}
                      step={5}
                      value={Math.round(fxBoost * 100)}
                      aria-label="Усиление громкости до максимума"
                      onChange={(e) => {
                        const boost = Number(e.target.value) / 100;
                        setFxBoost(boost);
                        engineRef.current?.setFxBoost(boost);
                      }}
                      className="flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const next = fxBoost >= 2.48 ? 1.0 : 2.5;
                        setFxBoost(next);
                        engineRef.current?.setFxBoost(next);
                        if (next >= 2.48) {
                          setVolume(1.0);
                          engineRef.current?.setVolume(1.0);
                          setToneVal(8000);
                          engineRef.current?.setTone(8000);
                        }
                        triggerHaptic(12);
                      }}
                      className={`siren-btn !min-h-[34px] px-3.5 text-xs shrink-0 ${
                        fxBoost >= 2.48 ? 'active' : ''
                      }`}
                    >
                      {fxBoost >= 2.48 ? '100%' : 'Макс'}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs text-[var(--dim)]">
                    <span>Эхо (улица)</span>
                    <span className="mono-nums font-medium text-white">
                      {Math.round(echoVal * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(echoVal * 100)}
                    aria-label="Эхо улица"
                    onChange={(e) => {
                      const val = Number(e.target.value) / 100;
                      setEchoVal(val);
                      engineRef.current?.setEcho(val);
                    }}
                    className="w-full"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs text-[var(--dim)]">
                    <span>Туннель (объём)</span>
                    <span className="mono-nums font-medium text-white">
                      {Math.round(tunnelVal * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(tunnelVal * 100)}
                    aria-label="Туннель объёмное эхо"
                    onChange={(e) => {
                      const val = Number(e.target.value) / 100;
                      setTunnelVal(val);
                      engineRef.current?.setTunnel(val);
                    }}
                    className="w-full"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs text-[var(--dim)]">
                    <span>Резкость звука</span>
                    <span className="mono-nums font-medium text-white">{toneVal} Гц</span>
                  </div>
                  <input
                    type="range"
                    min={800}
                    max={8000}
                    step={50}
                    value={toneVal}
                    aria-label="Резкость звука"
                    onChange={(e) => {
                      const freq = Number(e.target.value);
                      setToneVal(freq);
                      engineRef.current?.setTone(freq);
                    }}
                    className="w-full"
                  />
                </div>

                <div className="pt-4 border-t border-white/10 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--dim)]">Микрофон (PA / PTT)</span>
                    <span className="mono-nums font-medium text-[var(--acc)]">+{micDb} дБ</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={24}
                    step={2}
                    value={micDb}
                    aria-label="Усиление микрофона"
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setMicDb(val);
                      storage.set('alpan_mic_db', String(val));
                      engineRef.current?.setMicDb(val);
                    }}
                    className="w-full"
                  />
                  {engineSnap.micOn && (
                    <button
                      type="button"
                      onClick={() => engineRef.current?.disableMic()}
                      className="btn-secondary w-full mt-1"
                    >
                      Отключить микрофон
                    </button>
                  )}
                </div>
              </div>

              {/* Flags, Background Playback (over Telegram/Music), PWA & Discreet Admin */}
              <div className="panel-surface p-6 space-y-6">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-medium text-white m-0">Флаги на пульте</h3>
                    <button
                      type="button"
                      onClick={handleSelectAllFlags}
                      className="text-xs text-[var(--acc)] hover:underline cursor-pointer"
                    >
                      Выбрать все
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {FLAG_OPTIONS.map((f) => {
                      const active = enabledFlags.includes(f.id);
                      return (
                        <div
                          key={f.id}
                          className={`flex items-center justify-between gap-1.5 rounded-2xl border px-3 py-2 transition-colors ${
                            active
                              ? 'border-[var(--acc-border)] bg-[var(--acc-soft)]'
                              : 'border-white/10 bg-white/[0.025] opacity-75'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleToggleFlag(f.id)}
                            aria-pressed={active}
                            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <SingleFlagSvg id={f.id} width={24} height={16} />
                            <span className="text-xs font-medium text-white truncate">{f.label}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSelectSingleFlag(f.id)}
                            title={`Только ${f.label}`}
                            className="text-[10.5px] font-medium text-[var(--acc)] px-1.5 py-0.5 rounded bg-white/[0.06] hover:bg-white/[0.12] shrink-0 cursor-pointer"
                          >
                            1
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Play Over Telegram / Music Mode */}
                <div className="space-y-3 pt-4 border-t border-white/10">
                  <div>
                    <h3 className="text-base font-medium text-white m-0">Музыка в фоне</h3>
                    <p className="text-xs text-[var(--dim)] mt-1 m-0">
                      Для воспроизведения поверх голосовых в Telegram, Яндекс Музыки и Spotify выбери «Поверх музыки».
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setBgMusicMode('ambient');
                        storage.set('alpan_session_v3', 'ambient');
                        engineRef.current?.setSessionType('ambient');
                        triggerHaptic(8);
                      }}
                      className={`siren-btn py-2.5 px-3 text-xs leading-tight ${
                        bgMusicMode === 'ambient' ? 'active' : ''
                      }`}
                    >
                      <span className="block font-medium">Поверх музыки</span>
                      <span className="block text-[11px] font-normal text-[var(--dim)] mt-0.5">
                        Telegram и плеер играют
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBgMusicMode('playback');
                        storage.set('alpan_session_v3', 'playback');
                        engineRef.current?.setSessionType('playback');
                        triggerHaptic(8);
                      }}
                      className={`siren-btn py-2.5 px-3 text-xs leading-tight ${
                        bgMusicMode === 'playback' ? 'active' : ''
                      }`}
                    >
                      <span className="block font-medium">Только сирена</span>
                      <span className="block text-[11px] font-normal text-[var(--dim)] mt-0.5">
                        Громко в Safari
                      </span>
                    </button>
                  </div>
                  <p className="text-xs text-[var(--muted)] m-0">
                    Звуковой пакет: {engineSnap.loadedCount} из {engineSnap.totalCount}
                  </p>
                </div>

                {/* Clean Switch List */}
                <div className="space-y-3 pt-4 border-t border-white/10">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-white">Щелчки кнопок</span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !beepEnabled;
                        setBeepEnabled(next);
                        storage.set('alpan_beep', next ? '1' : '0');
                        engineRef.current?.setBeepEnabled(next);
                      }}
                      aria-pressed={beepEnabled}
                      className={`siren-btn px-4 py-1.5 text-xs min-h-[36px] ${beepEnabled ? 'active' : ''}`}
                    >
                      {beepEnabled ? 'Вкл' : 'Выкл'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-white">Вибро-отклик</span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !hapticEnabled;
                        setHapticEnabled(next);
                        storage.set('alpan_haptic', next ? '1' : '0');
                      }}
                      aria-pressed={hapticEnabled}
                      className={`siren-btn px-4 py-1.5 text-xs min-h-[36px] ${hapticEnabled ? 'active' : ''}`}
                    >
                      {hapticEnabled ? 'Вкл' : 'Выкл'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <span className="block text-xs text-white">Не выключать экран</span>
                      <span className="block text-[11px] text-[var(--muted)]">
                        {wakeLock.supported
                          ? wakeLock.active
                            ? 'Экран активен'
                            : 'Включается при нажатии'
                          : 'Не поддерживается'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => wakeLock.setEnabled(!wakeLock.enabled)}
                      disabled={!wakeLock.supported}
                      aria-pressed={wakeLock.enabled}
                      className={`siren-btn px-4 py-1.5 text-xs min-h-[36px] ${
                        wakeLock.enabled ? 'active' : ''
                      }`}
                    >
                      {wakeLock.enabled ? 'Вкл' : 'Выкл'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <span className="block text-xs text-white">Авто-приглушение</span>
                      <span className="block text-[11px] text-[var(--muted)]">
                        Приглушать сирену при MAN / HORN / PTT
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !duckingEnabled;
                        setDuckingEnabled(next);
                        storage.set('alpan_ducking', next ? '1' : '0');
                        engineRef.current?.setDuckingEnabled(next);
                      }}
                      aria-pressed={duckingEnabled}
                      className={`siren-btn px-4 py-1.5 text-xs min-h-[36px] ${
                        duckingEnabled ? 'active' : ''
                      }`}
                    >
                      {duckingEnabled ? 'Вкл' : 'Выкл'}
                    </button>
                  </div>
                </div>

                {/* Add to Home Screen (PWA) Guide */}
                <div className="space-y-3 pt-4 border-t border-white/10">
                  <div className="flex items-center gap-3">
                    <img
                      src="pwa-192x192.png"
                      alt="Иконка приложения Alpan 7007"
                      className="w-11 h-11 rounded-2xl border border-white/15 shrink-0 object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-medium text-white m-0">Добавить на главный экран</h3>
                      <p className="text-[11px] text-[var(--dim)] mt-0.5 leading-snug m-0">
                        {pwaInstall.isInstalled
                          ? 'Приложение установлено на экран Домой.'
                          : 'Отдельная иконка без браузерной строки.'}
                      </p>
                    </div>
                  </div>

                  {!pwaInstall.isInstalled && pwaInstall.isInstallable && (
                    <button
                      type="button"
                      onClick={() => void pwaInstall.install()}
                      className="btn-secondary w-full"
                    >
                      Установить на экран Домой
                    </button>
                  )}

                  {!pwaInstall.isInstalled && (
                    <div className="text-xs text-[var(--dim)] leading-relaxed space-y-1.5">
                      <p className="m-0">
                        <span className="font-medium text-white">iPhone / iPad (Safari):</span> Поделиться → На экран «Домой» → Добавить.
                      </p>
                      <p className="m-0">
                        <span className="font-medium text-white">Android (Chrome):</span> Меню → Установить приложение.
                      </p>
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <a
                    href={ALPAN_CHANNEL_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary !min-h-[38px] text-xs"
                  >
                    <TelegramIcon className="w-3.5 h-3.5 text-[#38bdf8] shrink-0" />
                    <span>Канал @alpanhazard</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setAdminModalOpen(true)}
                    className="text-xs text-[var(--muted)] hover:text-[var(--acc)] cursor-pointer transition-colors"
                  >
                    Админ-панель
                  </button>
                </div>
              </div>
            </section>
          </div>
        </div>

        {/* Global Persistent Footer (hidden on mobile where bottom-dock & header carry branding) */}
        <footer className="hidden lg:flex mt-8 pt-4 border-t border-white/10 justify-center">
          <BrandWatermark compact flags={enabledFlags} />
        </footer>
      </div>

      {/* Compact Mobile Bottom Navigation (4 Open Tabs) */}
      <nav
        aria-label="Разделы пульта"
        className="bottom-dock lg:hidden fixed left-1/2 -translate-x-1/2 bottom-[calc(10px+env(safe-area-inset-bottom))] w-[min(420px,calc(100%-24px))] grid grid-cols-4 p-1.5 rounded-[22px] z-20"
      >
        {(
          [
            { id: 'siren', label: 'Сирена', icon: Radio },
            { id: 'modes', label: 'СГУ', icon: Waves },
            { id: 'pnevma', label: 'Пневма', icon: Gauge },
            { id: 'settings', label: 'Настройки', icon: SlidersHorizontal },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                scrollPageToTop();
                triggerHaptic(8);
              }}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={`min-h-[46px] flex flex-col items-center justify-center rounded-[16px] transition-all cursor-pointer ${
                isActive
                  ? 'bg-[var(--acc-soft)] text-[var(--acc)] border border-[var(--acc-border)]'
                  : 'text-[var(--dim)] hover:text-white border border-transparent'
              }`}
            >
              <Icon className="w-4 h-4 stroke-[1.8]" aria-hidden="true" />
              <span className="text-[10.5px] font-medium mt-0.5 whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Mandatory First-Entry Gate: Main Telegram Channel + VPN Link */}
      {gateOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-5 bg-black/80 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gate-title"
        >
          <div className="panel-surface w-full max-w-sm p-6 text-left space-y-5">
            <div className="space-y-2">
              <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--acc)] m-0">
                Alpan 7007 · Доступ
              </p>
              <h2 id="gate-title" className="font-display text-xl sm:text-2xl font-medium text-white m-0">
                Подпишись, чтобы войти
              </h2>
              <p className="text-[13.5px] text-[var(--dim)] leading-relaxed m-0">
                Для входа в пульт подпишись на основной Telegram-канал{' '}
                <span className="font-medium text-white">@alpanhazard</span> и перейди по ссылке VPN.
              </p>
            </div>

            <div className="space-y-2.5">
              <a
                href={ALPAN_CHANNEL_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleChannelClick}
                className={channelClicked ? 'btn-secondary w-full justify-between' : 'btn-primary w-full justify-between'}
              >
                <span className="truncate">1. Подписаться на Telegram-канал</span>
                <span aria-hidden="true">{channelClicked ? '✓' : '↗'}</span>
              </a>
              <a
                href={BOT_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleBotClick}
                className={
                  botClicked
                    ? 'btn-secondary w-full justify-between'
                    : channelClicked
                    ? 'btn-primary w-full justify-between'
                    : 'btn-secondary w-full justify-between'
                }
              >
                <span className="truncate">2. Перейти по ссылке VPN</span>
                <span aria-hidden="true">{botClicked ? '✓' : '↗'}</span>
              </a>
              <button
                type="button"
                disabled={!channelClicked || !botClicked || gateCountdown > 0}
                onClick={() => void handleEnterApp()}
                className={`${
                  channelClicked && botClicked && gateCountdown === 0 ? 'btn-primary' : 'btn-secondary'
                } w-full disabled:opacity-40 disabled:pointer-events-none`}
              >
                {!channelClicked || !botClicked
                  ? 'Выполни оба шага выше'
                  : gateCountdown > 0
                  ? `Проверка... ${gateCountdown} сек`
                  : 'Продолжить в пульт ↗'}
              </button>
            </div>

            <BrandWatermark compact flags={enabledFlags} className="pt-2 border-t border-white/10" />
          </div>
        </div>
      )}

      {/* Admin Panel Modal */}
      <AdminPanelModal
        open={adminModalOpen}
        onClose={() => setAdminModalOpen(false)}
        isAdmin={isAdmin}
        adminClaimRequired={adminClaimRequired}
        onAdminAuthSuccess={() => onAdminAuthSuccess?.()}
        onAdminLogout={() => onAdminLogout?.()}
        currentUserId={userId}
        currentVipUrl={vipUrl}
        onLocalVipUrlUpdated={(nextUrl) => {
          setVipUrl(nextUrl);
          saveStoredVipState({ vipUrl: nextUrl });
        }}
      />

      {/* Microphone Audio Session Warning Modal */}
      {micWarningOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-5 bg-black/75 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mic-warn-title"
        >
          <div className="panel-surface w-full max-w-sm p-6 text-left space-y-5">
            <div className="flex items-start justify-between gap-3">
              <h2 id="mic-warn-title" className="font-display text-xl font-light text-white m-0">
                Микрофон (PTT)
              </h2>
              <button
                type="button"
                onClick={() => setMicWarningOpen(false)}
                aria-label="Закрыть предупреждение"
                className="w-8 h-8 rounded-full border border-white/15 bg-white/5 flex items-center justify-center text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[13.5px] text-[var(--dim)] leading-relaxed m-0">
              Включение микрофона для громкой связи может приостановить фоновую музыку в других приложениях. Сирена и фразы ДПС работают поверх музыки.
            </p>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={async () => {
                  setMicConfirmed(true);
                  storage.set('alpan_mic_ok', '1');
                  setMicWarningOpen(false);
                  micAuthPendingRef.current = true;
                  const ok = await engineRef.current?.authorizeMic();
                  micAuthPendingRef.current = false;
                  if (!ok) {
                    setMicConfirmed(false);
                    storage.set('alpan_mic_ok', '0');
                    setMicStatusMsg(engineRef.current?.lastMicError || 'Нет доступа к микрофону.');
                  }
                }}
                className="btn-primary w-full"
              >
                <span>Разрешить микрофон</span>
                <span aria-hidden="true">↗</span>
              </button>
              <button
                type="button"
                onClick={() => setMicWarningOpen(false)}
                className="btn-secondary w-full"
              >
                Отмена
              </button>
            </div>
            <BrandWatermark compact flags={enabledFlags} className="pt-2 border-t border-white/10" />
          </div>
        </div>
      )}
    </>
  );
}
