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

const GRACH_REL_SRC = 'assets/aistudio/Editing_siren_controller_studio___88d7c2dd-Photoroom_fc8d2d80.png';
const GRACH_ROOT_SRC = '/assets/aistudio/Editing_siren_controller_studio___88d7c2dd-Photoroom_fc8d2d80.png';

interface GrachConsoleProps {
  powered: boolean;
  sounding: boolean;
  mode: SirenMode;
  altActive: boolean;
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
  onPttDown: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPttUp: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPickRadioFile: () => void;
}

const GRACH_MODES: Array<{ mode: SirenMode; label: string }> = [
  { mode: 'standby', label: 'ВЫКЛ' },
  { mode: 'wail', label: 'WAIL' },
  { mode: 'yelp', label: 'YELP' },
  { mode: 'phaser', label: 'PULSAR' },
  { mode: 'pa', label: 'PA' },
  { mode: 'radio', label: 'RADIO' },
];

export const GrachConsole: React.FC<GrachConsoleProps> = ({
  powered,
  sounding,
  mode,
  altActive,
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
  onPttDown,
  onPttUp,
  onPickRadioFile,
}) => {
  const [imgSrc, setImgSrc] = useState(GRACH_REL_SRC);

  const hornLit = hornPressed || hornActive;
  const manLit = manPressed || (powered && altActive);
  const sirenLit = powered && (mode === 'wail' || mode === 'yelp');
  const pulsarLit = pulsarPressed || (powered && (pulsarActive || mode === 'phaser'));

  return (
    <div className="space-y-4">
      {/* Slim Status & Volume Bar */}
      <div className="alpan-hud-bar max-w-[384px] mx-auto">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              sounding || hornLit || manPressed || powered
                ? 'bg-[var(--acc)]'
                : 'bg-white/25'
            }`}
            aria-hidden="true"
          />
          <span className="font-hardware text-[12px] text-white whitespace-nowrap">
            ГРАЧ МД-200
          </span>
        </div>

        <input
          type="range"
          min={0}
          max={100}
          value={powered ? Math.round(volume * 100) : 0}
          onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
          aria-label="Громкость Грач МД-200"
          className="w-24 sm:w-28"
        />

        <span className="mono-nums text-xs font-medium text-[var(--dim)] shrink-0">
          {powered ? `${Math.round(volume * 100)}%` : 'OFF'}
        </span>
      </div>

      {/* Mode Strip */}
      <div className="max-w-[384px] mx-auto grid grid-cols-6 gap-1.5">
        {GRACH_MODES.map((item) => {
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

      {/* Real Studio PNG Grach Manipulator — Circular Aligned Buttons & Larger Mobile Scale */}
      <div className="relative w-full max-w-[360px] sm:max-w-[380px] mx-auto pb-9 select-none">
        <div className="relative w-full aspect-[54/84] overflow-hidden drop-shadow-[0_24px_40px_rgba(0,0,0,0.9)]">
          <div
            className="absolute"
            style={{
              left: '-38.8%',
              top: '-10.5%',
              width: '185.0%',
              height: '119.0%',
            }}
          >
          <img
            src={imgSrc}
            alt="Пульт Грач МД-200 Элект"
            loading="eager"
            decoding="async"
            onError={() => {
              if (imgSrc !== GRACH_ROOT_SRC) setImgSrc(GRACH_ROOT_SRC);
            }}
            draggable={false}
            className="w-full h-full object-fill pointer-events-none select-none"
          />

          {/* Side PTT Clip (ГГС) */}
          <button
            type="button"
            onPointerDown={onPttDown}
            onPointerUp={onPttUp}
            onPointerCancel={onPttUp}
            onLostPointerCapture={onPttUp}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="ГГС: удерживай для громкой связи"
            aria-pressed={pttPressed}
            style={{ left: '21.6%', top: '16.0%', width: '7.5%', height: '22.0%' }}
            className={`png-ptt no-select ${pttPressed ? 'lit' : ''}`}
          />

          {/* 3 LED Windows Above the Buttons (measured exact centers) */}
          <span
            style={{ left: '39.52%', top: '46.99%', width: '3.5%', height: '1.15%' }}
            className={`png-slot-led ${hornLit ? 'lit-red' : ''}`}
            aria-hidden="true"
          />
          <span
            style={{ left: '50.05%', top: '47.11%', width: '3.5%', height: '1.15%' }}
            className={`png-slot-led ${manLit || sirenLit ? 'lit-amber' : ''}`}
            aria-hidden="true"
          />
          <span
            style={{ left: '60.53%', top: '47.14%', width: '3.5%', height: '1.15%' }}
            className={`png-slot-led ${pulsarLit ? 'lit-sky' : ''}`}
            aria-hidden="true"
          />

          {/* Left Round Button: КРЯК / HORN */}
          <button
            type="button"
            onPointerDown={onHornDown}
            onPointerUp={onHornUp}
            onPointerCancel={onHornUp}
            onLostPointerCapture={onHornUp}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="КРЯК: воздушный сигнал ДПС"
            aria-pressed={hornLit}
            style={{ left: '36.2%', top: '55.7%', width: '7.2%', height: '7.2%' }}
            className={`png-round-glow no-select ${hornLit ? 'glow-red' : ''} ${
              hornPressed ? 'pressed' : ''
            }`}
          />

          {/* Center Round Button: РУЧН / MAN */}
          <button
            type="button"
            onPointerDown={onManDown}
            onPointerUp={onManUp}
            onPointerCancel={onManUp}
            onLostPointerCapture={onManUp}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="РУЧН: ручная сирена / смена"
            aria-pressed={manLit}
            style={{ left: '46.6%', top: '55.7%', width: '7.2%', height: '7.2%' }}
            className={`png-round-glow no-select ${manLit || sirenLit ? 'glow-amber' : ''} ${
              manPressed ? 'pressed' : ''
            }`}
          />

          {/* Right Round Button: PULSAR */}
          <button
            type="button"
            onPointerDown={onPulsarDown}
            onPointerUp={onPulsarUp}
            onPointerCancel={onPulsarUp}
            onLostPointerCapture={onPulsarUp}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="PULSAR: режим строб-сирены"
            aria-pressed={pulsarLit}
            style={{ left: '56.9%', top: '55.7%', width: '7.2%', height: '7.2%' }}
            className={`png-round-glow no-select ${pulsarLit ? 'glow-sky' : ''} ${
              pulsarPressed ? 'pressed' : ''
            }`}
          />
        </div>
        </div>

        {/* Full-URL Watermark Cleanly Beneath Grach Chassis (zero emblem overlap) */}
        <div className="absolute inset-x-1 bottom-0 z-20 flex justify-center">
          <SguWatermarkOverlay compact />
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
