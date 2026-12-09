import React, { useRef } from 'react';
import type { PnevmaSoundId } from '../audio/pnevmaAudio';
import type { SirenAudioEngine } from '../audio/sirenEngine';
import {
  type CornerKey,
  type PnevmaVehicleController,
  usePnevmaVehicle,
} from '../hooks/usePnevmaVehicle';
import { CamryStage } from './CamryStage';
import { SguWatermarkOverlay } from './RegionFlags';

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
  left: string;
  top: string;
  width: string;
  height: string;
  radiusClass: string;
  isMomentaryHold?: boolean;
}

const BUTTON_SPECS: ButtonSpec[] = [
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

interface PnevmaPanelProps {
  ctrl: PnevmaVehicleController;
  onHaptic: (pattern?: number | number[]) => void;
  compact?: boolean;
  cockpit?: boolean;
  hideTelemetry?: boolean;
}

export const PnevmaPanel: React.FC<PnevmaPanelProps> = ({
  ctrl,
  onHaptic,
  compact = false,
  cockpit = false,
  hideTelemetry = false,
}) => {
  const pointerOwnerRef = useRef<Map<number, PnevmaButtonId>>(new Map());

  const handlePress = (spec: ButtonSpec, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    pointerOwnerRef.current.set(e.pointerId, spec.id);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Unsupported
    }

    ctrl.setPressedId(spec.id);
    onHaptic(spec.id === 'all_down' || spec.id === 'preset_park' ? [14, 24] : 11);

    if (spec.id === 'bulb') {
      const nextLight = !ctrl.backlightOn;
      ctrl.setBacklightOn(nextLight);
      ctrl.handleToggleHeadlights();
      ctrl.setStatusLabel(nextLight ? 'ПОДСВЕТКА И ФАРЫ: ВКЛ' : 'ПОДСВЕТКА И ФАРЫ: ВЫКЛ');
      ctrl.triggerSound(spec.id, 'valve_click', {
        playbackRate: nextLight ? 1.06 : 0.92,
        gain: 0.95,
      });
      return;
    }

    let chosenSound: PnevmaSoundId = spec.sound;
    let chosenRate = spec.rate;

    if (spec.id === 'preset_ride') {
      const avg = (ctrl.levels.fl + ctrl.levels.fr + ctrl.levels.rl + ctrl.levels.rr) / 4;
      if (avg > 74) {
        chosenSound = 'drop_front';
        chosenRate = 1.02;
      } else {
        chosenSound = 'preset_ride';
        chosenRate = 1.0;
      }
    }

    ctrl.setStatusLabel(spec.actionText);
    ctrl.animateCornersToward(spec.corners);

    const isDown = chosenSound.startsWith('drop_') || chosenSound === 'preset_park';
    if (isDown) {
      const hasFront =
        spec.corners.fl !== undefined || spec.corners.fr !== undefined || spec.id === 'preset_ride';
      const hasRear =
        spec.corners.rl !== undefined || spec.corners.rr !== undefined || spec.id === 'preset_ride';
      ctrl.triggerMist(hasFront, hasRear);
    }

    ctrl.triggerSound(spec.id, chosenSound, {
      playbackRate: chosenRate,
      gain: spec.gain ?? 1.1,
      stopOppositeKeys: isDown ? OPPOSITE_UP : OPPOSITE_DOWN,
    });
  };

  const handleRelease = (spec: ButtonSpec, e: React.PointerEvent<HTMLButtonElement>) => {
    const owned = pointerOwnerRef.current.get(e.pointerId);
    if (owned !== spec.id && owned !== undefined) return;
    pointerOwnerRef.current.delete(e.pointerId);
    ctrl.setPressedId((prev) => (prev === spec.id ? null : prev));

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    if (spec.isMomentaryHold) {
      ctrl.releaseHoldSound(spec.id);
    }
  };

  return (
    <div className={cockpit ? 'h-full flex flex-col gap-3' : 'space-y-3'}>
      {/* Optional Live Air Suspension Telemetry Strip (hidden when hideTelemetry is set) */}
      {!hideTelemetry && (
        <div
          className={`instrument-lcd ${
            compact ? 'px-2.5 py-2' : 'px-4 py-3'
          } flex items-center justify-between gap-2 shrink-0`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 transition-colors ${
                  ctrl.pressedId || ctrl.backlightOn ? 'bg-[var(--acc)]' : 'bg-white/25'
                }`}
                aria-hidden="true"
              />
              <span
                className={`${
                  compact ? 'text-[9.5px]' : 'text-[11px]'
                } uppercase tracking-[0.1em] font-medium text-white truncate`}
              >
                {ctrl.statusLabel}
              </span>
            </div>
            <div className={`mt-1.5 grid grid-cols-4 ${compact ? 'gap-1.5' : 'gap-2 max-w-[250px]'}`}>
              {(
                [
                  ['ПЛ', ctrl.levels.fl],
                  ['ПП', ctrl.levels.fr],
                  ['ЗЛ', ctrl.levels.rl],
                  ['ЗП', ctrl.levels.rr],
                ] as const
              ).map(([tag, val]) => (
                <div key={tag} className="space-y-0.5">
                  <div
                    className={`flex items-center justify-between ${
                      compact ? 'text-[8.5px]' : 'text-[10px]'
                    } text-[var(--dim)]`}
                  >
                    <span>{tag}</span>
                    <span className="mono-nums text-white">{val}%</span>
                  </div>
                  <div className="h-[3px] rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--acc)] transition-all duration-100"
                      style={{ width: `${val}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col items-end shrink-0">
            <span
              className={`font-display mono-nums ${
                compact ? 'text-sm' : 'text-xl'
              } font-light text-white`}
            >
              {ctrl.avgPsi} PSI
            </span>
            <span className={`${compact ? 'text-[9px]' : 'text-[11px]'} text-[var(--acc)]`}>
              {ctrl.headlightsOn ? 'Фары вкл' : 'Фары выкл'}
            </span>
          </div>
        </div>
      )}

      {/* Original 17-Button Physical Remote Housing (IMG_0425_79b6fe0d.PNG) */}
      <div
        className={`panel-surface ${
          compact ? 'p-2' : 'p-4'
        } flex items-center justify-center ${cockpit ? 'flex-1' : ''}`}
      >
        <div
          className={`relative w-full ${
            compact
              ? 'max-w-[144px] sm:max-w-[205px]'
              : cockpit
                ? 'max-w-[235px]'
                : 'max-w-[300px] sm:max-w-[320px] pb-9'
          } select-none`}
        >
          <div className="relative w-full aspect-[544/1156] overflow-hidden">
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
                  ctrl.backlightOn
                    ? 'brightness-105 contrast-105 drop-shadow-[0_14px_24px_rgba(0,0,0,0.85)]'
                    : 'brightness-90 saturate-75 drop-shadow-[0_10px_18px_rgba(0,0,0,0.75)]'
                }`}
              />

              {BUTTON_SPECS.map((spec) => {
                const isActive = ctrl.pressedId === spec.id;
                const isBulbActive = spec.id === 'bulb' && ctrl.backlightOn;
                return (
                  <button
                    key={spec.id}
                    type="button"
                    aria-label={spec.label}
                    aria-pressed={spec.id === 'bulb' ? ctrl.backlightOn : isActive}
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
            </div>
          </div>

          {!compact && !cockpit && (
            <div className="absolute inset-x-1 bottom-0 z-20 flex justify-center">
              <SguWatermarkOverlay compact />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface PnevmaConsoleProps {
  getEngine: () => SirenAudioEngine | null;
  onHaptic: (pattern?: number | number[]) => void;
}

export const PnevmaConsole: React.FC<PnevmaConsoleProps> = ({ getEngine, onHaptic }) => {
  const ctrl = usePnevmaVehicle({ getEngine, onHaptic });
  return (
    <div className="space-y-4">
      <CamryStage ctrl={ctrl} />
      <PnevmaPanel ctrl={ctrl} onHaptic={onHaptic} />
    </div>
  );
};
