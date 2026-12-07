import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Radio } from 'lucide-react';
import type { SilverSpeaker, SirenMode } from '../audio/sirenEngine';
import {
  FlagId,
  RegionFlags,
  SguWatermarkOverlay,
  SITE_URL,
  TELEGRAM_CHANNEL_URL,
  TelegramIcon,
} from './RegionFlags';
import { RotaryKnob } from './RotaryKnob';

const H7_REL_SRC = 'assets/aistudio/__________________________8602dac1_2K-Photoroom_95046608.png';
const H7_ROOT_SRC = '/assets/aistudio/__________________________8602dac1_2K-Photoroom_95046608.png';

interface Hazard7007ConsoleProps {
  powered: boolean;
  sounding: boolean;
  mode: SirenMode;
  altActive: boolean;
  pulsarActive: boolean;
  wolfActive: boolean;
  volume: number;
  radioName: string | null;
  manPressed: boolean;
  hornPressed: boolean;
  hornActive: boolean;
  pttPressed: boolean;
  speaker: SilverSpeaker;
  manSharp: boolean;
  flags: FlagId[];
  onVolumeChange: (v: number) => void;
  onSelectMode: (mode: SirenMode) => void;
  onManDown: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onManUp: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onHornDown: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onHornUp: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPttDown: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPttUp: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onSpeakerChange: (speaker: SilverSpeaker) => void;
  onManSharpChange: (sharp: boolean) => void;
  onPickRadioFile: () => void;
  compact?: boolean;
}

const H7_DIAL_MODES: Array<{
  mode: SirenMode;
  label: string;
  deg: number;
  ledPos: { left: string; top: string };
  hitBox: React.CSSProperties;
}> = [
  {
    mode: 'hilo',
    label: 'HILO',
    deg: -58,
    ledPos: { left: '55.71%', top: '36.65%' },
    hitBox: { left: '47.0%', top: '34.8%', width: '10.4%', height: '3.6%' },
  },
  {
    mode: 'yelp',
    label: 'YELP',
    deg: -86,
    ledPos: { left: '53.48%', top: '40.64%' },
    hitBox: { left: '45.2%', top: '38.8%', width: '10.0%', height: '3.6%' },
  },
  {
    mode: 'wail',
    label: 'WAIL',
    deg: -110,
    ledPos: { left: '53.40%', top: '44.99%' },
    hitBox: { left: '45.0%', top: '43.1%', width: '10.2%', height: '3.6%' },
  },
  {
    mode: 'standby',
    label: 'STANDBY',
    deg: -133,
    ledPos: { left: '55.64%', top: '48.66%' },
    hitBox: { left: '42.4%', top: '47.0%', width: '15.0%', height: '3.6%' },
  },
  {
    mode: 'pa',
    label: 'PA',
    deg: -157,
    ledPos: { left: '59.37%', top: '50.75%' },
    hitBox: { left: '57.0%', top: '49.5%', width: '4.4%', height: '5.5%' },
  },
  {
    mode: 'radio',
    label: 'RADIO',
    deg: -183,
    ledPos: { left: '63.83%', top: '50.99%' },
    hitBox: { left: '61.6%', top: '49.5%', width: '7.4%', height: '5.5%' },
  },
];

const H7_ANGLES = H7_DIAL_MODES.map((m) => m.deg);

const SPEAKER_PROFILES: Array<{ id: SilverSpeaker; label: string }> = [
  { id: 'hazard', label: 'Hazard 7007' },
  { id: 'bell', label: 'Колокол' },
  { id: 'mid', label: 'Среднее' },
];

export const Hazard7007Console: React.FC<Hazard7007ConsoleProps> = ({
  powered,
  sounding,
  mode,
  altActive,
  pulsarActive,
  wolfActive,
  volume,
  radioName,
  manPressed,
  hornPressed,
  hornActive,
  pttPressed,
  speaker,
  manSharp,
  flags,
  onVolumeChange,
  onSelectMode,
  onManDown,
  onManUp,
  onHornDown,
  onHornUp,
  onPttDown,
  onPttUp,
  onSpeakerChange,
  onManSharpChange,
  onPickRadioFile,
  compact = false,
}) => {
  const [imgSrc, setImgSrc] = useState(H7_REL_SRC);

  const rawIdx = H7_DIAL_MODES.findIndex((m) => m.mode === mode);
  const modeIndex = rawIdx >= 0 ? rawIdx : 3;
  const modeKnobValue = modeIndex / (H7_DIAL_MODES.length - 1);

  const handleModeKnob = (v: number) => {
    const idx = Math.min(
      H7_DIAL_MODES.length - 1,
      Math.max(0, Math.round(v * (H7_DIAL_MODES.length - 1)))
    );
    const next = H7_DIAL_MODES[idx].mode;
    if (next !== mode || !powered) {
      onSelectMode(next);
    }
  };

  const cycleSpeaker = (dir: -1 | 1) => {
    const cur = SPEAKER_PROFILES.findIndex((p) => p.id === speaker);
    const nextIdx = (cur + dir + SPEAKER_PROFILES.length) % SPEAKER_PROFILES.length;
    onSpeakerChange(SPEAKER_PROFILES[nextIdx].id);
  };

  const hornLit = hornPressed || hornActive;
  const manLit = manPressed || (powered && (altActive || wolfActive || pulsarActive));
  const radioActive = powered && mode === 'radio';
  const activeSpeakerLabel =
    SPEAKER_PROFILES.find((p) => p.id === speaker)?.label ?? 'Hazard 7007';

  return (
    <div className="space-y-4">
      {/* Compact HUD Bar */}
      <div className="alpan-hud-bar max-w-[440px] mx-auto">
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
            PREMIER 7007
          </span>
        </div>

        <button
          type="button"
          onClick={() => onSelectMode(mode === 'phaser' ? 'standby' : 'phaser')}
          className={`px-3 py-1 rounded-full border text-[11px] font-medium tracking-[0.06em] cursor-pointer active:scale-95 transition-all ${
            powered && mode === 'phaser'
              ? 'border-[var(--acc-border)] bg-[var(--acc-soft)] text-[var(--acc)]'
              : 'border-white/12 bg-white/[0.04] text-[var(--dim)] hover:text-white'
          }`}
        >
          PULSAR + WOLF
        </button>

        <span className="mono-nums text-xs font-medium text-[var(--dim)] shrink-0">
          {powered ? `${Math.round(volume * 100)}%` : 'OFF'}
        </span>
      </div>

      {/* Real Studio PNG Premier Hazard 7007 — Tightly Cropped for Large Mobile Fit */}
      <div className="relative w-full max-w-[440px] mx-auto pb-9 select-none">
        <div className="relative w-full aspect-[678/415] overflow-hidden drop-shadow-[0_22px_38px_rgba(0,0,0,0.88)]">
          <div
            className="absolute"
            style={{
              left: '-24.4838%',
              top: '-71.0843%',
              width: '147.4926%',
              height: '240.9639%',
            }}
          >
          <img
            src={imgSrc}
            alt="Пульт Premier Hazard 7007"
            loading="eager"
            decoding="async"
            onError={() => {
              if (imgSrc !== H7_ROOT_SRC) setImgSrc(H7_ROOT_SRC);
            }}
            draggable={false}
            className="w-full h-full object-fill pointer-events-none select-none"
          />

          {/* 1. Power / OFF-VOL Dot + Click Hitbox */}
          <span
            style={{ left: '32.36%', top: '46.13%', width: '1.72%' }}
            className={`png-led-gold ${powered ? 'lit' : 'dim'}`}
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={() => onVolumeChange(powered ? 0 : 1)}
            aria-label={powered ? 'Выключить питание (OFF/VOL)' : 'Включить питание (OFF/VOL)'}
            aria-pressed={powered}
            style={{ left: '29.2%', top: '45.0%', width: '11.4%', height: '6.2%' }}
            className="png-hit no-select"
          />

          {/* 2. Left Knob: OFF / VOL */}
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{
              left: '36.55%',
              top: '39.0%',
              width: '12.2%',
              aspectRatio: '1 / 1',
            }}
          >
            <RotaryKnob
              fluid
              hideTicks
              variant="alpan"
              value={powered ? volume : 0}
              onChange={onVolumeChange}
              ariaLabel="OFF/VOL громкость и питание Hazard 7007"
              displayText={powered ? `${Math.round(volume * 100)}%` : 'OFF'}
            />
          </div>

          {/* 3. Exact Mode Dots + Clickable Mode Labels */}
          {H7_DIAL_MODES.map((item) => {
            const lit = powered && mode === item.mode;
            return (
              <React.Fragment key={item.mode}>
                <span
                  style={{
                    left: item.ledPos.left,
                    top: item.ledPos.top,
                    width: '1.72%',
                  }}
                  className={`png-led-gold ${lit ? 'lit' : 'dim'}`}
                  aria-hidden="true"
                />
                <button
                  type="button"
                  onClick={() => onSelectMode(item.mode)}
                  aria-label={`Режим ${item.label}`}
                  aria-pressed={lit}
                  style={item.hitBox}
                  className="png-hit no-select"
                />
              </React.Fragment>
            );
          })}

          {/* 4. Right Knob: MODE Selector */}
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{
              left: '63.15%',
              top: '41.4%',
              width: '15.0%',
              aspectRatio: '1 / 1',
            }}
          >
            <RotaryKnob
              fluid
              hideTicks
              variant="alpan"
              customAngles={H7_ANGLES}
              value={modeKnobValue}
              steps={H7_DIAL_MODES.length - 1}
              onTapStep={() => {
                const nextIdx = (modeIndex + 1) % H7_DIAL_MODES.length;
                onSelectMode(H7_DIAL_MODES[nextIdx].mode);
              }}
              onChange={handleModeKnob}
              ariaLabel="Переключатель режимов Premier Hazard 7007"
              displayText={H7_DIAL_MODES[modeIndex].label}
            />
          </div>

          {/* 5. Bottom-Left RJ45 PTT Socket */}
          <button
            type="button"
            onPointerDown={onPttDown}
            onPointerUp={onPttUp}
            onPointerCancel={onPttUp}
            onLostPointerCapture={onPttUp}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="PTT: удерживайте для громкой связи"
            aria-pressed={pttPressed}
            style={{ left: '29.8%', top: '56.4%', width: '10.6%', height: '11.4%' }}
            className={`png-ptt no-select ${pttPressed ? 'lit' : ''}`}
          />

          {/* 6. Left White Key: MAN */}
          <button
            type="button"
            onPointerDown={onManDown}
            onPointerUp={onManUp}
            onPointerCancel={onManUp}
            onLostPointerCapture={onManUp}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="MAN: ручная сирена / волк / смена"
            aria-pressed={manLit}
            style={{ left: '55.90%', top: '60.45%', width: '6.12%', height: '6.00%' }}
            className={`png-key no-select ${manLit ? 'man-lit' : ''} ${
              manPressed ? 'pressed' : ''
            }`}
          />

          {/* 7. Right White Key: HORN */}
          <button
            type="button"
            onPointerDown={onHornDown}
            onPointerUp={onHornUp}
            onPointerCancel={onHornUp}
            onLostPointerCapture={onHornUp}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="HORN: сигнал крякалки"
            aria-pressed={hornLit}
            style={{ left: '68.35%', top: '60.38%', width: '6.16%', height: '6.02%' }}
            className={`png-key no-select ${hornLit ? 'horn-lit' : ''} ${
              hornPressed ? 'pressed' : ''
            }`}
          />
        </div>
        </div>

        {/* Compact Watermark Beneath Chassis (hidden in side-by-side Pnevma view to keep layout clean) */}
        {!compact && (
          <div className="absolute inset-x-1 bottom-0 z-20 flex justify-center">
            <SguWatermarkOverlay compact />
          </div>
        )}
      </div>

      {/* Optional RADIO Track Picker */}
      {radioActive && (
        <div className="max-w-[440px] mx-auto flex items-center justify-between gap-2 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg)] px-3.5 py-2.5">
          <span className="text-xs text-[var(--dim)] truncate">
            {radioName ? `Трек: ${radioName}` : 'Выбери музыку для RADIO'}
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

      {/* Full Profile / MAN / Flags / Links (only in standalone Siren view, hidden in Twin Pnevma view) */}
      {!compact && (
        <>
          <div className="max-w-[440px] mx-auto grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="hazard-seg-track flex items-center justify-between gap-1 px-1.5">
              <button
                type="button"
                onClick={() => cycleSpeaker(-1)}
                aria-label="Предыдущий профиль звука"
                className="w-7 h-7 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] text-[var(--acc)] flex items-center justify-center cursor-pointer active:scale-95"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <span className="text-[11px] font-medium text-white truncate">
                <span className="text-[var(--dim)] mr-1">Звук:</span>
                {activeSpeakerLabel}
              </span>
              <button
                type="button"
                onClick={() => cycleSpeaker(1)}
                aria-label="Следующий профиль звука"
                className="w-7 h-7 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] text-[var(--acc)] flex items-center justify-center cursor-pointer active:scale-95"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="hazard-seg-track grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => onManSharpChange(false)}
                aria-pressed={!manSharp}
                className={`hazard-seg-btn !min-h-[32px] !text-[11px] ${!manSharp ? 'active-gold' : ''}`}
              >
                MAN Оригинал
              </button>
              <button
                type="button"
                onClick={() => onManSharpChange(true)}
                aria-pressed={manSharp}
                className={`hazard-seg-btn !min-h-[32px] !text-[11px] ${manSharp ? 'active-amber' : ''}`}
              >
                MAN Аналог
              </button>
            </div>
          </div>

          <div className="max-w-[440px] mx-auto flex flex-wrap items-center justify-between gap-2 px-1 pt-1">
            <RegionFlags compact flags={flags} />
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10.5px] sm:text-[11px] min-w-0">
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
        </>
      )}
    </div>
  );
};
