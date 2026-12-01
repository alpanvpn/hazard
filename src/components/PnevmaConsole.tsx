import React, { useEffect, useRef, useState } from 'react';
import { Lightbulb } from 'lucide-react';
import { PnevmaAudioController, type PnevmaSoundId } from '../audio/pnevmaAudio';
import type { SirenAudioEngine } from '../audio/sirenEngine';

interface PnevmaConsoleProps {
  getEngine: () => SirenAudioEngine | null;
  onHaptic: (pattern?: number | number[]) => void;
}

type CornerKey = 'fl' | 'fr' | 'rl' | 'rr';

interface CornerLevels {
  fl: number;
  fr: number;
  rl: number;
  rr: number;
}

type PnevmaButtonId =
  | 'all_up'
  | 'bulb'
  | 'all_down'
  | 'preset_ride'
  | 'preset_park'
  | 'front_up'
  | 'fl_up'
  | 'fr_up'
  | 'fl_down'
  | 'fr_down'
  | 'front_down'
  | 'rear_up'
  | 'rl_up'
  | 'rr_up'
  | 'rl_down'
  | 'rr_down'
  | 'rear_down';

interface ButtonSpec {
  id: PnevmaButtonId;
  label: string;
  actionText: string;
  sound: PnevmaSoundId;
  rate: number;
  gain?: number;
  corners: Partial<Record<CornerKey, number>>;
  /** Rectangles in full 1024x1536 PNG percentage space */
  left: string;
  top: string;
  width: string;
  height: string;
  radiusClass: string;
  isMomentaryHold?: boolean;
}

const BUTTON_SPECS: ButtonSpec[] = [
  // Left vertical stack
  {
    id: 'all_up',
    label: 'Поднять весь кузов',
    actionText: 'ПОДЪЁМ ВСЁ',
    sound: 'lift_all',
    rate: 1.0,
    gain: 1.08,
    corners: { fl: 100, fr: 100, rl: 100, rr: 100 },
    left: '30.2%',
    top: '26.8%',
    width: '15.1%',
    height: '10.6%',
    radiusClass: 'rounded-t-[999px] rounded-b-[14px]',
    isMomentaryHold: true,
  },
  {
    id: 'bulb',
    label: 'Подсветка и фары',
    actionText: 'ПОДСВЕТКА',
    sound: 'valve_click',
    rate: 1.0,
    gain: 0.95,
    corners: {},
    left: '30.2%',
    top: '38.5%',
    width: '15.1%',
    height: '11.0%',
    radiusClass: 'rounded-full',
  },
  {
    id: 'all_down',
    label: 'Приседание — спустить весь воздух',
    actionText: 'ПРИСЕДАНИЕ · СПУСК ВСЁ',
    sound: 'drop_all',
    rate: 1.0,
    gain: 1.25,
    corners: { fl: 0, fr: 0, rl: 0, rr: 0 },
    left: '30.2%',
    top: '49.9%',
    width: '15.1%',
    height: '11.3%',
    radiusClass: 'rounded-t-[14px] rounded-b-[999px]',
    isMomentaryHold: true,
  },
  {
    id: 'preset_ride',
    label: 'Ездовой уровень',
    actionText: 'ЕЗДА · 70%',
    sound: 'preset_ride',
    rate: 1.0,
    gain: 1.02,
    corners: { fl: 70, fr: 70, rl: 70, rr: 70 },
    left: '30.2%',
    top: '61.6%',
    width: '15.1%',
    height: '7.7%',
    radiusClass: 'rounded-[10px]',
  },
  {
    id: 'preset_park',
    label: 'Полная посадка',
    actionText: 'ПАРКОВКА · ПОЛ',
    sound: 'preset_park',
    rate: 1.0,
    gain: 1.22,
    corners: { fl: 0, fr: 0, rl: 0, rr: 0 },
    left: '30.2%',
    top: '69.7%',
    width: '15.1%',
    height: '7.3%',
    radiusClass: 'rounded-t-[10px] rounded-b-[16px]',
  },

  // Top Oval: Front Axle (Перед)
  {
    id: 'front_up',
    label: 'Поднять весь перед',
    actionText: 'ПЕРЕД ВВЕРХ',
    sound: 'lift_front',
    rate: 1.0,
    gain: 1.05,
    corners: { fl: 100, fr: 100 },
    left: '50.8%',
    top: '27.0%',
    width: '19.8%',
    height: '4.8%',
    radiusClass: 'rounded-t-[999px] rounded-b-[10px]',
    isMomentaryHold: true,
  },
  {
    id: 'fl_up',
    label: 'Перед лево вверх',
    actionText: 'ПЕР. ЛЕВ ↑',
    sound: 'lift_fl',
    rate: 1.0,
    gain: 1.0,
    corners: { fl: 100 },
    left: '48.2%',
    top: '31.9%',
    width: '12.3%',
    height: '8.4%',
    radiusClass: 'rounded-tl-[26px] rounded-tr-[14px] rounded-b-[6px]',
    isMomentaryHold: true,
  },
  {
    id: 'fr_up',
    label: 'Перед право вверх',
    actionText: 'ПЕР. ПРАВ ↑',
    sound: 'lift_fr',
    rate: 1.0,
    gain: 1.0,
    corners: { fr: 100 },
    left: '61.3%',
    top: '31.9%',
    width: '12.2%',
    height: '8.4%',
    radiusClass: 'rounded-tr-[26px] rounded-tl-[14px] rounded-b-[6px]',
    isMomentaryHold: true,
  },
  {
    id: 'fl_down',
    label: 'Перед лево вниз',
    actionText: 'ПЕР. ЛЕВ ↓',
    sound: 'drop_fl',
    rate: 1.0,
    gain: 1.18,
    corners: { fl: 0 },
    left: '48.2%',
    top: '40.4%',
    width: '12.3%',
    height: '8.3%',
    radiusClass: 'rounded-bl-[26px] rounded-br-[14px] rounded-t-[6px]',
    isMomentaryHold: true,
  },
  {
    id: 'fr_down',
    label: 'Перед право вниз',
    actionText: 'ПЕР. ПРАВ ↓',
    sound: 'drop_fr',
    rate: 1.0,
    gain: 1.18,
    corners: { fr: 0 },
    left: '61.3%',
    top: '40.4%',
    width: '12.2%',
    height: '8.3%',
    radiusClass: 'rounded-br-[26px] rounded-bl-[14px] rounded-t-[6px]',
    isMomentaryHold: true,
  },
  {
    id: 'front_down',
    label: 'Опустить весь перед',
    actionText: 'ПЕРЕД ВНИЗ',
    sound: 'drop_front',
    rate: 1.0,
    gain: 1.24,
    corners: { fl: 0, fr: 0 },
    left: '50.8%',
    top: '48.7%',
    width: '19.8%',
    height: '4.2%',
    radiusClass: 'rounded-b-[999px] rounded-t-[10px]',
    isMomentaryHold: true,
  },

  // Bottom Oval: Rear Axle (Зад)
  {
    id: 'rear_up',
    label: 'Поднять весь зад',
    actionText: 'ЗАД ВВЕРХ',
    sound: 'lift_rear',
    rate: 1.0,
    gain: 1.05,
    corners: { rl: 100, rr: 100 },
    left: '50.8%',
    top: '53.5%',
    width: '19.8%',
    height: '4.9%',
    radiusClass: 'rounded-t-[999px] rounded-b-[10px]',
    isMomentaryHold: true,
  },
  {
    id: 'rl_up',
    label: 'Зад лево вверх',
    actionText: 'ЗАД ЛЕВ ↑',
    sound: 'lift_rl',
    rate: 1.0,
    gain: 1.0,
    corners: { rl: 100 },
    left: '48.2%',
    top: '58.4%',
    width: '12.3%',
    height: '8.4%',
    radiusClass: 'rounded-tl-[26px] rounded-tr-[14px] rounded-b-[6px]',
    isMomentaryHold: true,
  },
  {
    id: 'rr_up',
    label: 'Зад право вверх',
    actionText: 'ЗАД ПРАВ ↑',
    sound: 'lift_rr',
    rate: 1.0,
    gain: 1.0,
    corners: { rr: 100 },
    left: '61.3%',
    top: '58.4%',
    width: '12.2%',
    height: '8.4%',
    radiusClass: 'rounded-tr-[26px] rounded-tl-[14px] rounded-b-[6px]',
    isMomentaryHold: true,
  },
  {
    id: 'rl_down',
    label: 'Зад лево вниз',
    actionText: 'ЗАД ЛЕВ ↓',
    sound: 'drop_rl',
    rate: 1.0,
    gain: 1.18,
    corners: { rl: 0 },
    left: '48.2%',
    top: '66.8%',
    width: '12.3%',
    height: '8.5%',
    radiusClass: 'rounded-bl-[26px] rounded-br-[14px] rounded-t-[6px]',
    isMomentaryHold: true,
  },
  {
    id: 'rr_down',
    label: 'Зад право вниз',
    actionText: 'ЗАД ПРАВ ↓',
    sound: 'drop_rr',
    rate: 1.0,
    gain: 1.18,
    corners: { rr: 0 },
    left: '61.3%',
    top: '66.8%',
    width: '12.2%',
    height: '8.5%',
    radiusClass: 'rounded-br-[26px] rounded-bl-[14px] rounded-t-[6px]',
    isMomentaryHold: true,
  },
  {
    id: 'rear_down',
    label: 'Опустить весь зад',
    actionText: 'ЗАД ВНИЗ',
    sound: 'drop_rear',
    rate: 1.0,
    gain: 1.24,
    corners: { rl: 0, rr: 0 },
    left: '50.8%',
    top: '75.3%',
    width: '19.8%',
    height: '4.0%',
    radiusClass: 'rounded-b-[999px] rounded-t-[10px]',
    isMomentaryHold: true,
  },
];

const OPPOSITE_UP = ['all_up', 'front_up', 'rear_up', 'fl_up', 'fr_up', 'rl_up', 'rr_up'];
const OPPOSITE_DOWN = ['all_down', 'front_down', 'rear_down', 'fl_down', 'fr_down', 'rl_down', 'rr_down'];

export const PnevmaConsole: React.FC<PnevmaConsoleProps> = ({ getEngine, onHaptic }) => {
  const audioRef = useRef<PnevmaAudioController | null>(null);
  if (!audioRef.current) {
    audioRef.current = new PnevmaAudioController();
  }

  const [pressedId, setPressedId] = useState<PnevmaButtonId | null>(null);
  const [statusLabel, setStatusLabel] = useState<string>('ГОТОВО · НАЖМИ КНОПКУ');
  const [backlightOn, setBacklightOn] = useState<boolean>(true);
  const [levels, setLevels] = useState<CornerLevels>({ fl: 68, fr: 68, rl: 68, rr: 68 });
  const pointerOwnerRef = useRef<Map<number, PnevmaButtonId>>(new Map());
  const animTimerRef = useRef<number | null>(null);

  useEffect(() => {
    void audioRef.current?.prefetch();
    return () => {
      audioRef.current?.stopAll();
      if (animTimerRef.current !== null) {
        window.clearInterval(animTimerRef.current);
      }
    };
  }, []);

  const animateCornersToward = (targets: Partial<Record<CornerKey, number>>, stepMs = 45) => {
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
  };

  const handlePress = (spec: ButtonSpec, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    pointerOwnerRef.current.set(e.pointerId, spec.id);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Unsupported on older touch targets
    }

    setPressedId(spec.id);
    onHaptic(spec.id === 'all_down' || spec.id === 'preset_park' ? [14, 24] : 11);

    if (spec.id === 'bulb') {
      const nextLight = !backlightOn;
      setBacklightOn(nextLight);
      setStatusLabel(nextLight ? 'ПОДСВЕТКА И ФАРЫ: ВКЛ' : 'ПОДСВЕТКА: ВЫКЛ');
      void audioRef.current?.triggerSound(spec.id, 'valve_click', getEngine(), {
        playbackRate: nextLight ? 1.06 : 0.92,
        gain: 0.95,
      });
      return;
    }

    let chosenSound: PnevmaSoundId = spec.sound;
    let chosenRate = spec.rate;

    // Smart direction for "Ездовой уровень (70%)" button
    if (spec.id === 'preset_ride') {
      const avg = (levels.fl + levels.fr + levels.rl + levels.rr) / 4;
      if (avg > 74) {
        chosenSound = 'drop_front';
        chosenRate = 1.02;
      } else {
        chosenSound = 'preset_ride';
        chosenRate = 1.0;
      }
    }

    setStatusLabel(spec.actionText);
    animateCornersToward(spec.corners);

    const isDown = chosenSound.startsWith('drop_') || chosenSound === 'preset_park';
    void audioRef.current?.triggerSound(spec.id, chosenSound, getEngine(), {
      playbackRate: chosenRate,
      gain: spec.gain ?? 1.1,
      stopOppositeKeys: isDown ? OPPOSITE_UP : OPPOSITE_DOWN,
    });
  };

  const handleRelease = (spec: ButtonSpec, e: React.PointerEvent<HTMLButtonElement>) => {
    const owned = pointerOwnerRef.current.get(e.pointerId);
    if (owned !== spec.id && owned !== undefined) return;
    pointerOwnerRef.current.delete(e.pointerId);
    setPressedId((prev) => (prev === spec.id ? null : prev));

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    if (spec.isMomentaryHold) {
      if (animTimerRef.current !== null) {
        window.clearInterval(animTimerRef.current);
        animTimerRef.current = null;
      }
      audioRef.current?.releaseButton(spec.id, getEngine(), true);
    }
  };

  const avgPsi = Math.round(22 + ((levels.fl + levels.fr + levels.rl + levels.rr) / 4) * 1.18);

  return (
    <div className="space-y-3">
      {/* Compact Live Air Suspension Telemetry Strip */}
      <div className="rounded-2xl border border-white/10 bg-black/45 px-3 py-2.5 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span
              className={`w-2 h-2 rounded-full transition-colors ${
                pressedId
                  ? 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.95)]'
                  : backlightOn
                    ? 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.75)]'
                    : 'bg-slate-600'
              }`}
            />
            <span className="text-[11px] font-extrabold tracking-wide text-white truncate">
              {statusLabel}
            </span>
          </div>
          <div className="mt-1.5 grid grid-cols-4 gap-1.5 max-w-[235px]">
            {(
              [
                ['ПЛ', levels.fl],
                ['ПП', levels.fr],
                ['ЗЛ', levels.rl],
                ['ЗП', levels.rr],
              ] as const
            ).map(([tag, val]) => (
              <div key={tag} className="rounded-md bg-white/5 px-1.5 py-0.5">
                <div className="flex items-center justify-between text-[9px] font-bold text-slate-400">
                  <span>{tag}</span>
                  <span className="mono-nums text-white">{val}%</span>
                </div>
                <div className="h-1 mt-0.5 rounded-full bg-black/70 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-rose-500 to-amber-400 transition-all duration-100"
                    style={{ width: `${val}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col items-end shrink-0">
          <span className="mono-nums text-sm font-extrabold text-amber-300">{avgPsi} PSI</span>
          <span
            className={`mt-0.5 inline-flex items-center gap-1 text-[10px] font-bold ${
              backlightOn ? 'text-rose-300' : 'text-slate-500'
            }`}
          >
            <Lightbulb className="w-3 h-3" aria-hidden="true" />
            <span>{backlightOn ? 'ФАРЫ ВКЛ' : 'ВЫКЛ'}</span>
          </span>
        </div>
      </div>

      {/* Cropped & Properly Scaled Remote Housing Frame (zero transparent margin waste) */}
      <div className="relative flex justify-center py-1">
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-10 top-6 bottom-6 rounded-full blur-2xl transition-opacity duration-300 ${
            pressedId
              ? 'bg-rose-600/25 opacity-100'
              : backlightOn
                ? 'bg-rose-500/12 opacity-90'
                : 'bg-sky-500/8 opacity-50'
          }`}
        />

        {/* Exact aspect [544 / 1156] crops the 1024x1536 PNG tightly to the remote body */}
        <div className="relative w-full max-w-[266px] sm:max-w-[288px] aspect-[544/1156] overflow-hidden select-none">
          <div
            className="absolute"
            style={{
              left: '-44.1176%',
              top: '-16.0900%',
              width: '188.2353%',
              height: '132.8720%',
            }}
          >
            <img
              src="assets/aistudio/IMG_0425_79b6fe0d.PNG"
              alt="Пульт управления пневмоподвеской"
              draggable={false}
              className={`w-full h-full object-fill select-none pointer-events-none transition-all duration-200 ${
                backlightOn
                  ? 'brightness-105 contrast-105 drop-shadow-[0_14px_24px_rgba(0,0,0,0.85)]'
                  : 'brightness-90 saturate-75 drop-shadow-[0_10px_18px_rgba(0,0,0,0.75)]'
              }`}
            />

            {/* All 17 Interactive Buttons Aligned Pixel-to-Pixel */}
            {BUTTON_SPECS.map((spec) => {
              const isActive = pressedId === spec.id;
              const isBulbActive = spec.id === 'bulb' && backlightOn;
              return (
                <button
                  key={spec.id}
                  type="button"
                  aria-label={spec.label}
                  aria-pressed={spec.id === 'bulb' ? backlightOn : isActive}
                  onPointerDown={(e) => handlePress(spec, e)}
                  onPointerUp={(e) => handleRelease(spec, e)}
                  onPointerCancel={(e) => handleRelease(spec, e)}
                  onContextMenu={(e) => e.preventDefault()}
                  style={{
                    left: spec.left,
                    top: spec.top,
                    width: spec.width,
                    height: spec.height,
                  }}
                  className={`absolute touch-manipulation cursor-pointer transition-all duration-75 outline-none focus-visible:ring-2 focus-visible:ring-rose-400/80 ${spec.radiusClass} ${
                    isActive
                      ? 'bg-rose-500/28 scale-[0.95] shadow-[inset_0_2px_10px_rgba(0,0,0,0.75),0_0_16px_rgba(244,63,94,0.55)] ring-1 ring-rose-400/70'
                      : isBulbActive
                        ? 'bg-rose-500/10 shadow-[0_0_12px_rgba(244,63,94,0.28)] hover:bg-white/5'
                        : 'bg-transparent hover:bg-white/[0.04]'
                  }`}
                />
              );
            })}

            {/* Clickable Telegram Branding Strip at Bottom of Remote */}
            <a
              href="https://t.me/alpanhazard"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Telegram @alpanhazard"
              style={{
                left: '30.0%',
                top: '78.2%',
                width: '41.0%',
                height: '6.2%',
              }}
              className="absolute rounded-lg hover:bg-rose-500/10 active:bg-rose-500/20 transition-colors"
            />
          </div>
        </div>
      </div>

      <p className="text-[11px] text-center text-[var(--dim)] leading-snug">
        Нажимай или удерживай любую кнопку на пульте — спуск, подъём осей и каждого колеса.
      </p>
    </div>
  );
};
