import React, { useState } from 'react';
import { Radio } from 'lucide-react';
import type { SirenMode } from '../audio/sirenEngine';
import {
  FlagId,
  RegionFlags,
  SguWatermarkOverlay,
  SITE_URL,
  TELEGRAM_CHANNEL_URL,
  TelegramIcon,
} from './RegionFlags';

const ELINA_REL_SRC = 'assets/aistudio/__________________________66f11c38-Photoroom_5aa9ef13.png';
const ELINA_ROOT_SRC = '/assets/aistudio/__________________________66f11c38-Photoroom_5aa9ef13.png';

interface ElinaConsoleProps {
  powered: boolean;
  sounding: boolean;
  mode: SirenMode;
  altActive: boolean;
  wolfActive: boolean;
  pulsarActive: boolean;
  volume: number;
  radioName: string | null;
  manPressed: boolean;
  hornPressed: boolean;
  hornActive: boolean;
  pulsarPressed: boolean;
  pttPressed: boolean;
  flags: FlagId[];
  onVolumeChange: (v: number) => void;
  onSelectMode: (mode: SirenMode) => void;
  onManDown: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onManUp: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onHornDown: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onHornUp: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPulsarDown: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPulsarUp: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onTriggerWolf: () => void;
  onPttDown: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPttUp: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPickRadioFile: () => void;
}

const ELINA_MODES: Array<{ mode: SirenMode; label: string }> = [
  { mode: 'standby', label: 'ВЫКЛ' },
  { mode: 'wail', label: 'WAIL' },
  { mode: 'yelp', label: 'YELP' },
  { mode: 'hilo', label: 'HILO' },
  { mode: 'pa', label: 'PA' },
  { mode: 'radio', label: 'RADIO' },
];

const ELINA_SIREN_CYCLE: SirenMode[] = ['wail', 'yelp', 'hilo', 'standby'];

export const ElinaConsole: React.FC<ElinaConsoleProps> = ({
  powered,
  sounding,
  mode,
  altActive,
  wolfActive,
  pulsarActive,
  volume,
  radioName,
  manPressed,
  hornPressed,
  hornActive,
  pulsarPressed,
  pttPressed,
  flags,
  onVolumeChange,
  onSelectMode,
  onManDown,
  onManUp,
  onHornDown,
  onHornUp,
  onPulsarDown,
  onPulsarUp,
  onTriggerWolf,
  onPttDown,
  onPttUp,
  onPickRadioFile,
}) => {
  const [imgSrc, setImgSrc] = useState(ELINA_REL_SRC);

  const hornLit = hornPressed || hornActive;
  const manLit = manPressed || (powered && altActive);
  const pulsarLit = pulsarPressed || (powered && pulsarActive);
  const sirenLit =
    powered && (mode === 'wail' || mode === 'yelp' || mode === 'hilo');

  const handleCycleElinaSiren = () => {
    const idx = ELINA_SIREN_CYCLE.indexOf(mode);
    const next = ELINA_SIREN_CYCLE[(idx + 1) % ELINA_SIREN_CYCLE.length];
    onSelectMode(next);
  };

  return (
    <div className="space-y-4">
      {/* Slim Status & Mode Strip above Real PNG Manipulator */}
      <div className="alpan-hud-bar max-w-[384px] mx-auto">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              sounding || hornLit || manPressed || wolfActive || powered
                ? 'bg-[var(--acc)]'
                : 'bg-white/25'
            }`}
            aria-hidden="true"
          />
          <span className="font-hardware text-[12px] text-white whitespace-nowrap">
            СМЕРЧ-200
          </span>
        </div>

        <input
          type="range"
          min={0}
          max={100}
          value={powered ? Math.round(volume * 100) : 0}
          onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
          aria-label="Громкость Элина Смерч-200"
          className="w-24 sm:w-28"
        />

        <span className="mono-nums text-xs font-medium text-[var(--dim)] shrink-0">
          {powered ? `${Math.round(volume * 100)}%` : 'OFF'}
        </span>
      </div>

      {/* Quick Mode Selector Strip */}
      <div className="max-w-[384px] mx-auto grid grid-cols-6 gap-1.5">
        {ELINA_MODES.map((item) => {
          const active = powered && mode === item.mode;
          return (
            <button
              key={item.mode}
              type="button"
              onClick={() => onSelectMode(item.mode)}
              aria-pressed={active}
              className={`min-h-[36px] rounded-xl border text-[10.5px] font-medium tracking-[0.04em] cursor-pointer transition-all ${
                active
                  ? 'border-[var(--acc-border)] bg-[var(--acc-soft)] text-[var(--acc)]'
                  : 'border-white/10 bg-white/[0.03] text-[var(--dim)] hover:text-white'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {powered && mode === 'radio' && (
        <div className="max-w-[384px] mx-auto flex items-center justify-between gap-2 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg)] px-3.5 py-2">
          <span className="text-xs text-[var(--dim)] truncate">
            {radioName ? `Трек: ${radioName}` : 'Выбери трек для RADIO'}
          </span>
          <button
            type="button"
            onClick={onPickRadioFile}
            className="text-xs font-medium text-[var(--acc)] hover:underline flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Radio className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{radioName ? 'Сменить' : 'Выбрать'}</span>
          </button>
        </div>
      )}

      {/* Real Studio PNG Manipulator — Pixel-Aligned Buttons & Larger Mobile Scale */}
      <div className="relative w-full max-w-[360px] sm:max-w-[380px] mx-auto aspect-[54/84] overflow-hidden select-none drop-shadow-[0_24px_40px_rgba(0,0,0,0.9)]">
        <div
          className="absolute"
          style={{
            left: '-39.2%',
            top: '-14.0%',
            width: '185.0%',
            height: '119.0%',
          }}
        >
          <img
            src={imgSrc}
            alt="Пульт Элина Смерч-200"
            loading="eager"
            decoding="async"
            onError={() => {
              if (imgSrc !== ELINA_ROOT_SRC) setImgSrc(ELINA_ROOT_SRC);
            }}
            draggable={false}
            className="w-full h-full object-fill pointer-events-none select-none"
          />

          {/* 1. Side PTT Clip (ГГС) */}
          <button
            type="button"
            onPointerDown={onPttDown}
            onPointerUp={onPttUp}
            onPointerCancel={onPttUp}
            onLostPointerCapture={onPttUp}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="Тангента ГГС (удерживай для голоса)"
            aria-pressed={pttPressed}
            style={{ left: '22.0%', top: '24.2%', width: '7.8%', height: '25.2%' }}
            className={`png-ptt no-select ${pttPressed ? 'lit' : ''}`}
          />

          {/* 2. Top-Left Round Button: MANUAL (exact 37.90, 25.49) */}
          <button
            type="button"
            onPointerDown={onManDown}
            onPointerUp={onManUp}
            onPointerCancel={onManUp}
            onLostPointerCapture={onManUp}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="MANUAL: ручная сирена / смена"
            aria-pressed={manLit}
            style={{ left: '35.25%', top: '22.8%', width: '5.35%', height: '5.35%' }}
            className={`png-round-glow no-select ${manLit ? 'glow-sky' : ''} ${
              manPressed ? 'pressed' : ''
            }`}
          />

          {/* 3. Top-Right Round Button: СВЕТ / PULSAR (exact 62.71, 25.61) */}
          <button
            type="button"
            onPointerDown={onPulsarDown}
            onPointerUp={onPulsarUp}
            onPointerCancel={onPulsarUp}
            onLostPointerCapture={onPulsarUp}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="СВЕТ / PULSAR: удерживай для строб-сирены"
            aria-pressed={pulsarLit}
            style={{ left: '60.05%', top: '22.95%', width: '5.35%', height: '5.35%' }}
            className={`png-round-glow no-select ${pulsarLit ? 'glow-amber' : ''} ${
              pulsarPressed ? 'pressed' : ''
            }`}
          />

          {/* 4. Row 2 Left Round Button: AIR-HORN (exact 38.93, 36.45) */}
          <button
            type="button"
            onPointerDown={onHornDown}
            onPointerUp={onHornUp}
            onPointerCancel={onHornUp}
            onLostPointerCapture={onHornUp}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="AIR-HORN: крякалка Элина"
            aria-pressed={hornLit}
            style={{ left: '36.25%', top: '33.8%', width: '5.35%', height: '5.35%' }}
            className={`png-round-glow no-select ${hornLit ? 'glow-red' : ''} ${
              hornPressed ? 'pressed' : ''
            }`}
          />

          {/* 5. Row 2 Right Round Button: ГОРЯЧАЯ КЛАВИША (WOLF, exact 61.72, 36.52) */}
          <button
            type="button"
            onClick={onTriggerWolf}
            aria-label="ГОРЯЧАЯ КЛАВИША: сигнал Волк"
            aria-pressed={wolfActive}
            style={{ left: '59.05%', top: '33.85%', width: '5.35%', height: '5.35%' }}
            className={`png-round-glow no-select ${wolfActive ? 'glow-amber' : ''}`}
          />

          {/* 6. Large Embossed "ЭЛИНА" Paddle (Cycle WAIL / YELP / HILO) */}
          <button
            type="button"
            onClick={handleCycleElinaSiren}
            aria-label="ЭЛИНА: переключить сирену WAIL / YELP / HILO"
            aria-pressed={sirenLit}
            style={{ left: '36.8%', top: '43.4%', width: '27.0%', height: '8.8%' }}
            className={`png-oval-glow no-select ${sirenLit ? 'glow-sky' : ''}`}
          />

          {/* 7. Lower Oval Button: СТОП / STANDBY */}
          <button
            type="button"
            onClick={() => onSelectMode('standby')}
            aria-label="Сбросить режим сирены (STANDBY)"
            style={{ left: '40.5%', top: '53.3%', width: '19.6%', height: '7.5%' }}
            className="png-oval-glow no-select"
          />

          {/* 8. Full-URL Inline Engraved Watermark on Lower Body */}
          <div
            className="absolute z-20 flex justify-center"
            style={{ left: '24%', right: '24%', top: '66.4%' }}
          >
            <SguWatermarkOverlay compact />
          </div>
        </div>
      </div>

      {/* Flags & Full Inline Links */}
      <div className="max-w-[384px] mx-auto flex flex-wrap items-center justify-between gap-2 px-1">
        <RegionFlags compact flags={flags} />
        <div className="flex flex-wrap items-center justify-end gap-x-2.5 gap-y-0.5 text-[11px]">
          <a
            href={SITE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[var(--dim)] hover:underline no-underline whitespace-nowrap"
          >
            {SITE_URL}
          </a>
          <a
            href={TELEGRAM_CHANNEL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-[var(--acc)] hover:underline no-underline whitespace-nowrap"
          >
            <TelegramIcon className="w-3.5 h-3.5 text-[#38bdf8] shrink-0" />
            <span>{TELEGRAM_CHANNEL_URL}</span>
          </a>
        </div>
      </div>
    </div>
  );
};
