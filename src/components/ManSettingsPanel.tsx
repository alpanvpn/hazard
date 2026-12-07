import React, { useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import {
  DEFAULT_MAN_CONFIG,
  MAN_PRESETS,
  type ManPresetConfig,
  type ManTransitionStyle,
  type SguSystemId,
} from '../types/sgu';

interface ManSettingsPanelProps {
  manConfig: ManPresetConfig;
  manSiren: 'hold' | 'toggle';
  manStyle: 'siren' | 'wolf';
  manResponse: 'sharp' | 'smooth';
  sguSystem?: SguSystemId;
  onChangeConfig: (next: ManPresetConfig) => void;
  onChangeManSiren: (next: 'hold' | 'toggle') => void;
  onChangeManStyle: (next: 'siren' | 'wolf') => void;
  onChangeManResponse: (next: 'sharp' | 'smooth') => void;
}

const QUICK_HZ_CHIPS = [540, 680, 880, 1120, 1420, 1760];

export const ManSettingsPanel: React.FC<ManSettingsPanelProps> = ({
  manConfig,
  manSiren,
  manStyle,
  manResponse,
  onChangeConfig,
  onChangeManSiren,
  onChangeManStyle,
  onChangeManResponse,
}) => {
  const [stepDraft, setStepDraft] = useState('1000');

  const isStandard = manConfig.presetId === 'standard';
  const showStepsEditor = !isStandard;
  const hasCustomRange =
    manConfig.fMin !== DEFAULT_MAN_CONFIG.fMin ||
    manConfig.fMax !== DEFAULT_MAN_CONFIG.fMax ||
    manConfig.speed !== 1.0;

  const handleSelectPreset = (cfg: ManPresetConfig) => {
    onChangeConfig({
      ...cfg,
      steps: [...cfg.steps],
    });
  };

  const handleEnableCustom = () => {
    const baseSteps =
      manConfig.steps.length >= 2 ? [...manConfig.steps] : [600, 1000, 800, 1200];
    onChangeConfig({
      ...manConfig,
      presetId: 'custom',
      steps: baseSteps,
      fMin: Math.min(...baseSteps),
      fMax: Math.max(...baseSteps),
    });
  };

  const handleAddStep = (hzVal?: number) => {
    const raw = hzVal ?? Number(stepDraft);
    if (!Number.isFinite(raw)) return;
    const clamped = Math.round(Math.max(300, Math.min(2500, raw)));
    const nextSteps = [...manConfig.steps, clamped].slice(0, 8);
    onChangeConfig({
      ...manConfig,
      presetId: 'custom',
      steps: nextSteps,
      fMin: Math.min(...nextSteps),
      fMax: Math.max(...nextSteps),
    });
  };

  const handleRemoveStep = (idx: number) => {
    if (manConfig.steps.length <= 2) return;
    const nextSteps = manConfig.steps.filter((_, i) => i !== idx);
    onChangeConfig({
      ...manConfig,
      presetId: 'custom',
      steps: nextSteps,
      fMin: Math.min(...nextSteps),
      fMax: Math.max(...nextSteps),
    });
  };

  const handleRangeChange = (key: 'fMin' | 'fMax', val: number) => {
    const nextMin =
      key === 'fMin' ? Math.min(val, manConfig.fMax - 50) : manConfig.fMin;
    const nextMax =
      key === 'fMax' ? Math.max(val, manConfig.fMin + 50) : manConfig.fMax;

    const midA = Math.round(nextMin + (nextMax - nextMin) * 0.48);
    const midB = Math.round(nextMin + (nextMax - nextMin) * 0.25);
    const nextSteps =
      manConfig.presetId === 'custom' && manConfig.steps.length > 2
        ? manConfig.steps.map((s) => Math.max(nextMin, Math.min(nextMax, s)))
        : [nextMin, midA, midB, nextMax];

    onChangeConfig({
      ...manConfig,
      presetId: isStandard ? 'standard' : 'custom',
      fMin: nextMin,
      fMax: nextMax,
      steps: isStandard ? [nextMin, nextMax] : nextSteps,
    });
  };

  const handleSpeedChange = (speed: number) => {
    onChangeConfig({
      ...manConfig,
      speed,
    });
  };

  const handleTransitionChange = (transition: ManTransitionStyle) => {
    onChangeConfig({
      ...manConfig,
      presetId: isStandard ? 'custom' : manConfig.presetId,
      transition,
    });
  };

  return (
    <div className="pt-4 border-t border-white/10 space-y-5">
      {/* Header + Reset */}
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-medium text-white m-0">Настройки MAN и герцовки</h3>
        {!isStandard || hasCustomRange ? (
          <button
            type="button"
            onClick={() => handleSelectPreset(DEFAULT_MAN_CONFIG)}
            className="text-xs text-[var(--acc)] hover:underline flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>Сброс</span>
          </button>
        ) : (
          <span className="text-[11px] text-[var(--muted)]">
            400–1550 Гц
          </span>
        )}
      </div>

      {/* Presets Grid */}
      <div className="grid grid-cols-2 gap-2">
        {MAN_PRESETS.map((preset) => {
          const active = manConfig.presetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleSelectPreset(preset.config)}
              aria-pressed={active}
              className={`siren-btn min-h-[46px] px-3 py-2 text-left flex flex-col justify-center ${
                active ? 'active' : ''
              }`}
            >
              <span className="text-xs font-medium leading-tight truncate w-full">
                {preset.label}
              </span>
              <span className="text-[11px] font-normal text-[var(--dim)] leading-tight truncate w-full mt-0.5">
                {preset.hint}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={handleEnableCustom}
          aria-pressed={manConfig.presetId === 'custom'}
          className={`siren-btn min-h-[46px] px-3 py-2 text-left col-span-2 flex items-center justify-between ${
            manConfig.presetId === 'custom' ? 'active' : ''
          }`}
        >
          <div className="min-w-0">
            <span className="text-xs font-medium block leading-tight">
              Свой пресет (шаги перелива)
            </span>
            <span className="text-[11px] font-normal text-[var(--dim)] block leading-tight mt-0.5 truncate">
              {manConfig.steps.join(' → ')} Гц
            </span>
          </div>
          <span className="text-xs text-[var(--acc)] shrink-0 ml-2">
            Шаги
          </span>
        </button>
      </div>

      {/* Speed & Frequency (Hz) Sliders */}
      <div className="space-y-4 pt-1">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--dim)]">Скорость перелива MAN</span>
            <span className="mono-nums font-medium text-[var(--acc)]">
              {manConfig.speed.toFixed(2)}×
            </span>
          </div>
          <input
            type="range"
            min={0.5}
            max={2.5}
            step={0.05}
            value={manConfig.speed}
            aria-label="Скорость MAN"
            onChange={(e) => handleSpeedChange(Number(e.target.value))}
            className="w-full"
          />
        </div>

        {/* Min / Max Hz Sliders */}
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--dim)]">Низ (Гц)</span>
              <span className="mono-nums font-medium text-white">{manConfig.fMin}</span>
            </div>
            <input
              type="range"
              min={350}
              max={1350}
              step={10}
              value={manConfig.fMin}
              aria-label="Нижняя частота MAN"
              onChange={(e) => handleRangeChange('fMin', Number(e.target.value))}
              className="w-full"
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--dim)]">Верх (Гц)</span>
              <span className="mono-nums font-medium text-white">{manConfig.fMax}</span>
            </div>
            <input
              type="range"
              min={600}
              max={2200}
              step={10}
              value={manConfig.fMax}
              aria-label="Верхняя частота MAN"
              onChange={(e) => handleRangeChange('fMax', Number(e.target.value))}
              className="w-full"
            />
          </div>
        </div>

        {/* Step Sequence Editor */}
        {showStepsEditor && (
          <div className="space-y-3 pt-3 border-t border-white/10">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleTransitionChange('glide')}
                aria-pressed={manConfig.transition === 'glide'}
                className={`siren-btn min-h-[38px] py-1.5 px-3 text-xs ${
                  manConfig.transition === 'glide' ? 'active' : ''
                }`}
              >
                Плавный перелив
              </button>
              <button
                type="button"
                onClick={() => handleTransitionChange('step')}
                aria-pressed={manConfig.transition === 'step'}
                className={`siren-btn min-h-[38px] py-1.5 px-3 text-xs ${
                  manConfig.transition === 'step' ? 'active' : ''
                }`}
              >
                Быстрые ступеньки
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--dim)]">
                  Шаги частоты при удержании MAN
                </span>
                <span className="mono-nums text-[var(--muted)]">{manConfig.steps.length}/8</span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {manConfig.steps.map((hz, idx) => (
                  <span
                    key={`${idx}-${hz}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1 text-xs mono-nums text-white"
                  >
                    <span>{hz}</span>
                    {manConfig.steps.length > 2 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveStep(idx)}
                        aria-label={`Удалить шаг ${hz} Гц`}
                        className="text-white/55 hover:text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    )}
                  </span>
                ))}
              </div>

              {manConfig.steps.length < 8 && (
                <div className="space-y-2 pt-1">
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_HZ_CHIPS.map((hz) => (
                      <button
                        key={hz}
                        type="button"
                        onClick={() => handleAddStep(hz)}
                        className="px-2.5 py-1 rounded-lg border border-white/12 bg-white/[0.03] hover:bg-white/[0.08] text-[11px] mono-nums text-[var(--dim)] hover:text-white cursor-pointer"
                      >
                        +{hz}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={300}
                      max={2500}
                      step={25}
                      value={stepDraft}
                      onChange={(e) => setStepDraft(e.target.value)}
                      aria-label="Частота нового шага Гц"
                      className="glass-input mono-nums !w-24 !min-h-[38px] !py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddStep()}
                      className="btn-secondary !min-h-[38px] !px-4 text-xs"
                    >
                      Добавить Гц
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Behavior when primary siren or standby */}
      <div className="space-y-2.5 pt-3 border-t border-white/10">
        <span className="block text-xs text-[var(--dim)]">
          Поведение кнопки MAN / СМЕНА
        </span>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onChangeManSiren('hold')}
            aria-pressed={manSiren === 'hold'}
            className={`siren-btn min-h-[40px] py-1.5 px-3 text-xs ${
              manSiren === 'hold' ? 'active' : ''
            }`}
          >
            Пока держишь
          </button>
          <button
            type="button"
            onClick={() => onChangeManSiren('toggle')}
            aria-pressed={manSiren === 'toggle'}
            className={`siren-btn min-h-[40px] py-1.5 px-3 text-xs ${
              manSiren === 'toggle' ? 'active' : ''
            }`}
          >
            Переключает тон
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onChangeManStyle('siren')}
            aria-pressed={manStyle === 'siren'}
            className={`siren-btn min-h-[40px] py-1.5 px-3 text-xs ${
              manStyle === 'siren' ? 'active' : ''
            }`}
          >
            Ручная сирена
          </button>
          <button
            type="button"
            onClick={() => onChangeManStyle('wolf')}
            aria-pressed={manStyle === 'wolf'}
            className={`siren-btn min-h-[40px] py-1.5 px-3 text-xs ${
              manStyle === 'wolf' ? 'active' : ''
            }`}
          >
            Волк (WOLF)
          </button>
        </div>

        <span className="block text-xs text-[var(--dim)] pt-1">
          Старт и отпускание MAN (STANDBY)
        </span>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onChangeManResponse('sharp')}
            aria-pressed={manResponse === 'sharp'}
            className={`siren-btn min-h-[40px] py-1.5 px-3 text-xs ${
              manResponse === 'sharp' ? 'active' : ''
            }`}
          >
            Резкий (по умолчанию)
          </button>
          <button
            type="button"
            onClick={() => onChangeManResponse('smooth')}
            aria-pressed={manResponse === 'smooth'}
            className={`siren-btn min-h-[40px] py-1.5 px-3 text-xs ${
              manResponse === 'smooth' ? 'active' : ''
            }`}
          >
            Плавный
          </button>
        </div>
      </div>
    </div>
  );
};
