import React, { useState } from 'react';
import { Plus, RotateCcw, Sliders, X } from 'lucide-react';
import {
  DEFAULT_MAN_CONFIG,
  MAN_PRESETS,
  type ManPresetConfig,
  type ManTransitionStyle,
} from '../types/sgu';

interface ManSettingsPanelProps {
  manConfig: ManPresetConfig;
  manSiren: 'hold' | 'toggle';
  manStyle: 'siren' | 'wolf';
  onChangeConfig: (next: ManPresetConfig) => void;
  onChangeManSiren: (next: 'hold' | 'toggle') => void;
  onChangeManStyle: (next: 'siren' | 'wolf') => void;
}

const QUICK_HZ_CHIPS = [480, 600, 800, 1000, 1200, 1500, 1785];

export const ManSettingsPanel: React.FC<ManSettingsPanelProps> = ({
  manConfig,
  manSiren,
  manStyle,
  onChangeConfig,
  onChangeManSiren,
  onChangeManStyle,
}) => {
  const [stepDraft, setStepDraft] = useState('1000');

  const isStandard = manConfig.presetId === 'standard';
  const showStepsEditor = !isStandard;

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
    <div className="rounded-xl border border-white/12 bg-black/35 p-3 space-y-3">
      {/* Header + Reset */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs sm:text-sm font-extrabold text-white flex items-center gap-1.5">
          <Sliders className="w-3.5 h-3.5 text-[var(--acc)] shrink-0" aria-hidden="true" />
          <span>Настройки MAN</span>
        </span>
        {!isStandard || manConfig.speed !== 1.0 ? (
          <button
            type="button"
            onClick={() => handleSelectPreset(DEFAULT_MAN_CONFIG)}
            className="text-[11px] font-bold text-[var(--acc)] hover:underline flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>Стандарт</span>
          </button>
        ) : (
          <span className="text-[10.5px] font-bold text-[var(--ok)]">
            Стандарт · &gt;350 мс → PULSAR
          </span>
        )}
      </div>

      {/* Presets Grid */}
      <div className="grid grid-cols-2 gap-1.5">
        {MAN_PRESETS.map((preset) => {
          const active = manConfig.presetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleSelectPreset(preset.config)}
              aria-pressed={active}
              className={`siren-btn min-h-[42px] px-2.5 py-1.5 text-left flex flex-col justify-center ${
                active ? 'active' : ''
              }`}
            >
              <span className="text-[11.5px] font-extrabold leading-tight truncate w-full">
                {preset.label}
              </span>
              <span className="text-[10px] font-medium opacity-75 leading-tight truncate w-full mt-0.5">
                {preset.hint}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={handleEnableCustom}
          aria-pressed={manConfig.presetId === 'custom'}
          className={`siren-btn min-h-[42px] px-2.5 py-1.5 text-left col-span-2 flex items-center justify-between ${
            manConfig.presetId === 'custom' ? 'active' : ''
          }`}
        >
          <div>
            <span className="text-[11.5px] font-extrabold block leading-tight">
              Свой пресет (герцовка и шаги)
            </span>
            <span className="text-[10px] font-medium opacity-75 block leading-tight mt-0.5">
              {manConfig.steps.join(' → ')} Гц
            </span>
          </div>
          <span className="text-[11px] font-extrabold text-[var(--acc)] shrink-0 ml-2">
            Настроить
          </span>
        </button>
      </div>

      {/* Mode Summary + Speed & Frequency Controls */}
      <div className="rounded-lg border border-white/10 bg-black/40 p-2.5 space-y-2.5">
        {/* Speed Slider (always accessible) */}
        <div>
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="text-[var(--dim)] font-semibold">Скорость перелива MAN</span>
            <span className="mono-nums font-bold text-white">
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
            className="w-full accent-[var(--acc)]"
          />
        </div>

        {/* Custom Frequency & Step Sequence Editor (for non-standard presets) */}
        {showStepsEditor && (
          <div className="space-y-2.5 border-t border-white/10 pt-2">
            {/* Min / Max Hz sliders */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <div className="flex items-center justify-between text-[10.5px] mb-0.5">
                  <span className="text-[var(--dim)]">Низ (Гц)</span>
                  <span className="mono-nums font-bold text-white">{manConfig.fMin}</span>
                </div>
                <input
                  type="range"
                  min={350}
                  max={1350}
                  step={10}
                  value={manConfig.fMin}
                  aria-label="Нижняя частота MAN"
                  onChange={(e) => handleRangeChange('fMin', Number(e.target.value))}
                  className="w-full accent-[var(--acc)]"
                />
              </div>
              <div>
                <div className="flex items-center justify-between text-[10.5px] mb-0.5">
                  <span className="text-[var(--dim)]">Верх (Гц)</span>
                  <span className="mono-nums font-bold text-white">{manConfig.fMax}</span>
                </div>
                <input
                  type="range"
                  min={600}
                  max={2200}
                  step={10}
                  value={manConfig.fMax}
                  aria-label="Верхняя частота MAN"
                  onChange={(e) => handleRangeChange('fMax', Number(e.target.value))}
                  className="w-full accent-[var(--acc)]"
                />
              </div>
            </div>

            {/* Transition Mode */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => handleTransitionChange('glide')}
                aria-pressed={manConfig.transition === 'glide'}
                className={`siren-btn min-h-[36px] py-1.5 px-2 text-[11px] ${
                  manConfig.transition === 'glide' ? 'active' : ''
                }`}
              >
                Плавный перелив
              </button>
              <button
                type="button"
                onClick={() => handleTransitionChange('step')}
                aria-pressed={manConfig.transition === 'step'}
                className={`siren-btn min-h-[36px] py-1.5 px-2 text-[11px] ${
                  manConfig.transition === 'step' ? 'active' : ''
                }`}
              >
                Быстрые ступеньки
              </button>
            </div>

            {/* Step Sequence Chips + Quick Add */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10.5px]">
                <span className="text-[var(--dim)] font-semibold">
                  Шаги частоты (при удержании MAN):
                </span>
                <span className="mono-nums text-white/75">{manConfig.steps.length}/8</span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {manConfig.steps.map((hz, idx) => (
                  <span
                    key={`${idx}-${hz}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-black/55 px-2 py-1 text-[11px] mono-nums font-bold text-white"
                  >
                    <span>{hz}</span>
                    {manConfig.steps.length > 2 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveStep(idx)}
                        aria-label={`Удалить шаг ${hz} Гц`}
                        className="text-white/55 hover:text-rose-400 cursor-pointer"
                      >
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    )}
                  </span>
                ))}
              </div>

              {manConfig.steps.length < 8 && (
                <div className="space-y-1.5 pt-0.5">
                  <div className="flex flex-wrap gap-1">
                    {QUICK_HZ_CHIPS.map((hz) => (
                      <button
                        key={hz}
                        type="button"
                        onClick={() => handleAddStep(hz)}
                        className="px-2 py-1 rounded-md border border-white/12 bg-white/5 hover:bg-white/12 text-[10.5px] mono-nums font-bold text-white/85 cursor-pointer"
                      >
                        +{hz}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={300}
                      max={2500}
                      step={25}
                      value={stepDraft}
                      onChange={(e) => setStepDraft(e.target.value)}
                      aria-label="Частота нового шага Гц"
                      className="mono-nums w-24 rounded-lg border border-white/20 bg-black/50 px-2.5 py-1.5 text-xs font-bold text-white outline-none focus:border-[var(--acc)]"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddStep()}
                      className="siren-btn min-h-[34px] px-3 py-1 text-[11px] flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Добавить Гц</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Behavior when primary siren or standby */}
      <div className="space-y-2 border-t border-white/10 pt-2.5">
        <span className="block text-[11px] font-bold text-[var(--dim)]">
          Поведение кнопки MAN / СМЕНА
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onChangeManSiren('hold')}
            aria-pressed={manSiren === 'hold'}
            className={`siren-btn min-h-[38px] py-1.5 px-2 text-[11.5px] ${
              manSiren === 'hold' ? 'active' : ''
            }`}
          >
            Пока держишь
          </button>
          <button
            type="button"
            onClick={() => onChangeManSiren('toggle')}
            aria-pressed={manSiren === 'toggle'}
            className={`siren-btn min-h-[38px] py-1.5 px-2 text-[11.5px] ${
              manSiren === 'toggle' ? 'active' : ''
            }`}
          >
            Переключает тон
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onChangeManStyle('siren')}
            aria-pressed={manStyle === 'siren'}
            className={`siren-btn min-h-[38px] py-1.5 px-2 text-[11.5px] ${
              manStyle === 'siren' ? 'active' : ''
            }`}
          >
            Ручная сирена
          </button>
          <button
            type="button"
            onClick={() => onChangeManStyle('wolf')}
            aria-pressed={manStyle === 'wolf'}
            className={`siren-btn min-h-[38px] py-1.5 px-2 text-[11.5px] ${
              manStyle === 'wolf' ? 'active' : ''
            }`}
          >
            «Волк» (WOLF)
          </button>
        </div>
      </div>
    </div>
  );
};
