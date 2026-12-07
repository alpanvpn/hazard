import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { BrandWatermark } from './RegionFlags';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        aria-label="Установить приложение на экран Домой"
        className="btn-secondary !min-h-[42px] !px-3.5 text-xs whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5 text-[var(--acc)]" aria-hidden="true" />
        <span className="hidden sm:inline">Установить</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        aria-label="Как добавить на экран Домой"
        className="btn-secondary !min-h-[42px] !px-3.5 text-xs whitespace-nowrap shrink-0"
      >
        <Share className="w-3.5 h-3.5 text-[var(--acc)]" aria-hidden="true" />
        <span className="hidden sm:inline">{isIOS ? 'Домой' : 'PWA'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="panel-surface w-full max-w-sm p-6 text-left space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 id="pwa-guide-title" className="font-display text-lg font-light text-white m-0">
                На экран «Домой»
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Закрыть инструкцию"
                className="w-8 h-8 rounded-full border border-white/15 bg-white/5 flex items-center justify-center text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <ol className="space-y-2 text-[13px] text-[var(--dim)] list-decimal pl-4 m-0">
                <li>Нажми кнопку <span className="font-medium text-white">«Поделиться»</span> внизу Safari.</li>
                <li>Прокрути вниз и выбери <span className="font-medium text-white">«На экран «Домой»»</span>.</li>
                <li>Открой иконку <span className="font-medium text-[var(--acc)]">Alpan 7007</span> — в режиме PWA сирена стабильнее работает поверх музыки.</li>
              </ol>
            ) : (
              <ol className="space-y-2 text-[13px] text-[var(--dim)] list-decimal pl-4 m-0">
                <li>Открой меню браузера (три точки в углу).</li>
                <li>Выбери <span className="font-medium text-white">«Установить приложение»</span> или <span className="font-medium text-white">«Добавить на главный экран»</span>.</li>
              </ol>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="btn-primary w-full"
            >
              <span>Понятно</span>
            </button>
            <BrandWatermark compact className="pt-3 border-t border-white/10" />
          </div>
        </div>
      )}
    </>
  );
};
