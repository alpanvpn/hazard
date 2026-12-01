import React, { useState } from 'react';
import { Settings } from 'lucide-react';
import type { SirenMode } from '../audio/sirenEngine';
import { FlagId, RegionFlags, SITE_URL, TELEGRAM_CHANNEL_URL } from './RegionFlags';
import { RotaryKnob } from './RotaryKnob';

const ALPAN_REL_SRC = 'assets/aistudio/IMG_0367_54048fff.PNG';
const ALPAN_ROOT_SRC = '/assets/aistudio/IMG_0367_54048fff.PNG';
const ALPAN_BUST_SRC = '/assets/aistudio/IMG_0367_54048fff.PNG?v=2';

interface HazardAlpanConsoleProps {
  powered: boolean;
  sounding: boolean;
  mode: SirenMode;
  altActive: boolean;
  altTargetMode?: SirenMode;
  pulsarActive: boolean;
  wolfActive: boolean;
  volume: number;
  radioName: string | null;
  manStyle: 'siren' | 'wolf';
  manPressed: boolean;
  hornPressed: boolean;
  hornActive: boolean;
  pttPressed: boolean;
  flags: FlagId[];
  onVolumeChange: (v: number) => void;
  onSelectMode: (mode: SirenMode) => void;
  onToggleManStyle: () => void;
  onManDown: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onManUp: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onHornDown: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onHornUp: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPttDown: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPttUp: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onOpenSettings: () => void;
  onPickRadioFile: () => void;
}

const ALPAN_MODES: Array<{
  mode: SirenMode;
  label: string;
  angle: number;
  ledPos: { left: string; top: string };
  hitBox: React.CSSProperties;
}> = [
  {
    mode: 'radio',
    label: 'RADIO',
    angle: -88.1,
    ledPos: { left: '49.18%', top: '58.22%' },
    hitBox: { left: '40.5%', top: '55.4%', width: '10.6%', height: '6.2%' },
  },
  {
    mode: 'pa',
    label: 'PA',
    angle: -61.4,
    ledPos: { left: '49.26%', top: '52.57%' },
    hitBox: { left: '40.5%', top: '49.8%', width: '10.6%', height: '5.5%' },
  },
  {
    mode: 'standby',
    label: 'STANDBY',
    angle: -38.1,
    ledPos: { left: '53.01%', top: '47.71%' },
    hitBox: { left: '50.6%', top: '34.8%', width: '5.0%', height: '14.5%' },
  },
  {
    mode: 'wail',
    label: 'WAIL',
    angle: -15.3,
    ledPos: { left: '60.27%', top: '45.06%' },
    hitBox: { left: '57.7%', top: '36.8%', width: '5.2%', height: '10.2%' },
  },
  {
    mode: 'yelp',
    label: 'YELP',
    angle: 7.7,
    ledPos: { left: '68.58%', top: '45.04%' },
    hitBox: { left: '65.9%', top: '36.8%', width: '5.3%', height: '10.2%' },
  },
  {
    mode: 'hilo',
    label: 'HILO',
    angle: 31.5,
    ledPos: { left: '75.91%', top: '47.62%' },
    hitBox: { left: '73.3%', top: '39.2%', width: '5.3%', height: '10.4%' },
  },
];

const ALPAN_ANGLES = ALPAN_MODES.map((m) => m.angle);

const MODE_TEXT: Record<SirenMode, string> = {
  standby: 'STANDBY',
  wail: 'WAIL',
  yelp: 'YELP',
  hilo: 'HILO',
  pa: 'PA',
  radio: 'RADIO',
  phaser: 'PULSAR',
  melody: 'MAN',
};

export const HazardAlpanConsole: React.FC<HazardAlpanConsoleProps> = ({
  powered,
  sounding,
  mode,
  altActive,
  altTargetMode,
  pulsarActive,
  wolfActive,
  volume,
  radioName,
  manStyle,
  manPressed,
  hornPressed,
  hornActive,
  pttPressed,
  flags,
  onVolumeChange,
  onSelectMode,
  onToggleManStyle,
  onManDown,
  onManUp,
  onHornDown,
  onHornUp,
  onPttDown,
  onPttUp,
  onOpenSettings,
  onPickRadioFile,
}) => {
  const [imgSrc, setImgSrc] = useState<string>(ALPAN_REL_SRC);

  const handleImgError = () => {
    if (imgSrc === ALPAN_REL_SRC) {
      setImgSrc(ALPAN_ROOT_SRC);
    } else if (imgSrc === ALPAN_ROOT_SRC) {
      setImgSrc(ALPAN_BUST_SRC);
    }
  };

  const modeIndex = Math.max(
    0,
    ALPAN_MODES.findIndex((m) => m.mode === mode)
  );
  const modeKnobValue = modeIndex / (ALPAN_MODES.length - 1);

  const handleModeKnob = (v: number) => {
    const idx = Math.min(
      ALPAN_MODES.length - 1,
      Math.max(0, Math.round(v * (ALPAN_MODES.length - 1)))
    );
    const next = ALPAN_MODES[idx].mode;
    if (next !== mode || !powered) {
      onSelectMode(next);
    }
  };

  const hornLit = hornPressed || hornActive;
  const manLit =
    manPressed || (powered && (altActive || wolfActive || pulsarActive));

  const hudModeLabel = !powered
    ? 'ВЫКЛЮЧЕНО'
    : hornLit
    ? 'HORN'
    : pulsarActive
    ? 'PULSAR'
    : wolfActive
    ? 'ВОЛК · WOLF'
    : pttPressed
    ? 'PTT · ГГС'
    : altActive && altTargetMode
    ? MODE_TEXT[altTargetMode]
    : manPressed && (mode === 'standby' || mode === 'pa' || mode === 'radio')
    ? manStyle === 'wolf'
      ? 'РЕЖИМ WOLF'
      : 'MAN · СИРЕНА'
    : mode === 'standby'
    ? manStyle === 'wolf'
      ? 'РЕЖИМ WOLF'
      : 'РЕЖИМ MAN'
    : `РЕЖИМ ${MODE_TEXT[mode]}`;

  return (
    <div className="space-y-2.5">
      {/* Compact HUD Strip for status, MAN/WOLF switch, Radio pick, and Settings */}
      <div className="alpan-hud-bar max-w-[340px] mx-auto">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              sounding || hornLit || pulsarActive || wolfActive
                ? 'bg-[#ef4444] shadow-[0_0_8px_#ef4444]'
                : powered
                ? 'bg-[#22c55e] shadow-[0_0_7px_#22c55e]'
                : 'bg-white/25'
            }`}
            aria-hidden="true"
          />
          <span className="font-mono text-xs font-extrabold tracking-wider text-white whitespace-nowrap">
            HAZARD 7007
          </span>
        </div>

        <button
          type="button"
          onClick={mode === 'radio' ? onPickRadioFile : onToggleManStyle}
          title={
            mode === 'radio'
              ? 'Выбрать трек RADIO'
              : 'Переключить режим MAN (Волк / Сирена)'
          }
          className="px-2.5 py-1 rounded-md border border-[#ef4444]/40 bg-[#ef4444]/12 hover:bg-[#ef4444]/20 text-[11px] font-extrabold tracking-wider text-[#fca5a5] truncate max-w-[148px] cursor-pointer active:scale-95 transition-transform"
        >
          {mode === 'radio' && radioName ? `RADIO · ${radioName}` : hudModeLabel}
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <span className="mono-nums text-[11px] font-extrabold text-white/85">
            {powered ? `${Math.round(volume * 100)}%` : 'OFF'}
          </span>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Открыть настройки"
            className="w-7 h-7 rounded-lg border border-white/15 bg-white/5 text-white/80 hover:text-white flex items-center justify-center cursor-pointer active:scale-90 transition-transform"
          >
            <Settings className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Exact PNG Hardware Unit with Working Interactive Controls */}
      <div className="relative w-full max-w-[318px] mx-auto aspect-[760/1480] overflow-hidden select-none drop-shadow-[0_20px_36px_rgba(0,0,0,0.85)]">
        <div
          className="absolute"
          style={{
            left: '-17.3684%',
            top: '-0.2703%',
            width: '134.7368%',
            height: '103.7838%',
          }}
        >
          <img
            src={imgSrc}
            alt="Пульт HAZARD ALPAN 7007"
            loading="eager"
            decoding="async"
            onError={handleImgError}
            draggable={false}
            className="w-full h-full object-fill pointer-events-none select-none"
          />

          {/* 1. RJ45 Socket — Hold for PTT (Mic) */}
          <button
            type="button"
            onPointerDown={onPttDown}
            onPointerUp={onPttUp}
            onPointerCancel={onPttUp}
            onLostPointerCapture={onPttUp}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="PTT: удерживайте для громкой связи через микрофон"
            aria-pressed={pttPressed}
            style={{ left: '17.4%', top: '13.8%', width: '23.0%', height: '15.2%' }}
            className={`alpan-png-ptt no-select ${pttPressed ? 'lit' : ''}`}
          />

          {/* 2. Power LED (next to OFF/VOL) */}
          <span
            style={{ left: '56.03%', top: '19.60%', width: '2.9%' }}
            className={`alpan-png-led ${powered ? 'lit' : 'dim'}`}
            aria-hidden="true"
          />

          {/* 3. Top Rotating OFF/VOL Knob */}
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{
              left: '67.38%',
              top: '23.27%',
              width: '22.8%',
              aspectRatio: '1 / 1',
            }}
          >
            <RotaryKnob
              fluid
              hideTicks
              variant="alpan"
              value={powered ? volume : 0}
              onChange={onVolumeChange}
              ariaLabel="OFF/VOL громкость и питание"
              displayText={powered ? `${Math.round(volume * 100)}%` : 'OFF'}
            />
          </div>

          {/* 4. Top White Square Key — MAN */}
          <button
            type="button"
            onPointerDown={onManDown}
            onPointerUp={onManUp}
            onPointerCancel={onManUp}
            onLostPointerCapture={onManUp}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="Кнопка MAN"
            aria-pressed={manLit}
            style={{ left: '18.2%', top: '47.2%', width: '13.4%', height: '8.1%' }}
            className={`alpan-png-key no-select ${manLit ? 'man-lit' : ''} ${
              manPressed ? 'pressed' : ''
            }`}
          />

          {/* 5. Bottom White Square Key — HORN */}
          <button
            type="button"
            onPointerDown={onHornDown}
            onPointerUp={onHornUp}
            onPointerCancel={onHornUp}
            onLostPointerCapture={onHornUp}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="Кнопка HORN"
            aria-pressed={hornLit}
            style={{ left: '18.0%', top: '62.4%', width: '13.6%', height: '8.3%' }}
            className={`alpan-png-key no-select ${hornLit ? 'horn-lit' : ''} ${
              hornPressed ? 'pressed' : ''
            }`}
          />

          {/* 6. Mode LEDs & Clickable Mode Labels */}
          {ALPAN_MODES.map((item) => {
            const lit = powered && mode === item.mode;
            return (
              <React.Fragment key={item.mode}>
                <span
                  style={{
                    left: item.ledPos.left,
                    top: item.ledPos.top,
                    width: '3.0%',
                  }}
                  className={`alpan-png-led ${lit ? 'lit' : 'dim'}`}
                  aria-hidden="true"
                />
                <button
                  type="button"
                  onClick={() => onSelectMode(item.mode)}
                  aria-label={`Режим ${item.label}`}
                  aria-pressed={lit}
                  style={item.hitBox}
                  className="alpan-png-hit no-select"
                />
              </React.Fragment>
            );
          })}

          {/* 7. Bottom Rotating Mode Knob */}
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{
              left: '65.82%',
              top: '58.59%',
              width: '25.8%',
              aspectRatio: '1 / 1',
            }}
          >
            <RotaryKnob
              fluid
              hideTicks
              variant="alpan"
              customAngles={ALPAN_ANGLES}
              value={modeKnobValue}
              steps={ALPAN_MODES.length - 1}
              onTapStep={() => {
                const nextIdx = (modeIndex + 1) % ALPAN_MODES.length;
                onSelectMode(ALPAN_MODES[nextIdx].mode);
              }}
              onChange={handleModeKnob}
              ariaLabel="Переключатель режимов HAZARD ALPAN"
              displayText={MODE_TEXT[mode]}
            />
          </div>
          {/* 8. Site Link & Telegram @alpanhazard printed cleanly on bottom-right of SGU chassis */}
          <div
            className="absolute z-20 flex flex-col items-end text-right gap-[2px] pointer-events-auto"
            style={{
              right: '15.4%',
              top: '76.2%',
              maxWidth: '25.5%',
            }}
          >
            <a
              href={SITE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-sans text-[7.2px] sm:text-[7.8px] font-bold leading-tight tracking-[-0.02em] text-[#fca5a5] hover:text-white hover:underline no-underline whitespace-nowrap drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
            >
              alpanvpn.github.io/hazard
            </a>
            <a
              href={TELEGRAM_CHANNEL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-sans text-[7.4px] sm:text-[8px] font-extrabold leading-tight tracking-[-0.015em] text-[#56bfff] hover:text-white hover:underline no-underline whitespace-nowrap drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
            >
              Telegram: @alpanhazard
            </a>
          </div>
        </div>
      </div>

      {/* Compact Region Flags Centered Below Console */}
      <div className="flex items-center justify-center max-w-[340px] mx-auto px-1">
        <RegionFlags compact flags={flags} />
      </div>
    </div>
  );
};
