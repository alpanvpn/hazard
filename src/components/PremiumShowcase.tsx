import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { SITE_URL, TELEGRAM_CHANNEL_URL, TelegramIcon } from './RegionFlags';

const SUPPORT_TG_URL = 'https://t.me/aitral';
const BOT_URL = 'https://t.me/AlpanVPNrobot?start=alpan';

const COMBINED_REMOTES_REL_SRC =
  'assets/aistudio/Combining_remote_controls_in_image_71253a1d_2K-Photoroom_5b1d9a71.png';
const COMBINED_REMOTES_ROOT_SRC =
  '/assets/aistudio/Combining_remote_controls_in_image_71253a1d_2K-Photoroom_5b1d9a71.png';

interface PremiumShowcaseProps {
  userId: string;
  paidReferrals: number;
  vipUnlocked: boolean;
  vipUrl: string | null;
  onGoToSettings: () => void;
  onCopyReferralLink?: () => void;
  copiedRefLink?: boolean;
  inSettings?: boolean;
  compact?: boolean;
}

export const PremiumShowcase: React.FC<PremiumShowcaseProps> = ({
  userId,
  paidReferrals,
  vipUnlocked,
  vipUrl,
  onGoToSettings,
  onCopyReferralLink,
  copiedRefLink = false,
  inSettings = false,
  compact = false,
}) => {
  const [imgFallback, setImgFallback] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  const clampedRefs = Math.min(3, Math.max(0, paidReferrals));
  const progressPct = Math.round((clampedRefs / 3) * 100);

  const handleCopyId = async () => {
    try {
      await navigator.clipboard?.writeText(userId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 2200);
    } catch {
      setCopiedId(false);
    }
  };

  return (
    <article className={`premium-card ${compact ? 'p-4 sm:p-6' : 'p-5 sm:p-7'} space-y-5`}>
      {/* Highlighted Header */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 text-[11px] uppercase tracking-[0.14em]">
          <span className="font-semibold text-amber-300">Закрытый доступ · VIP</span>
          <span className="inline-flex items-center gap-1.5 font-medium text-red-400">
            <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>{vipUnlocked ? 'Открыто' : 'Премиум'}</span>
          </span>
        </div>

        <h3 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight leading-tight m-0 text-white">
          Премиум <span className="text-amber-300">СГУ</span>
        </h3>
        <p className="text-[14px] sm:text-[15px] text-white/80 leading-relaxed m-0">
          Внутри — <strong className="text-white">множество разных премиум-пультов</strong> (например,{' '}
          <span className="font-semibold text-red-400">CHE K13</span>,{' '}
          <span className="font-semibold text-amber-300">ING 06</span>,{' '}
          <span className="font-semibold text-emerald-300">DAG 05</span> и другие модели) + уникальная база звуков, которых нет в бесплатной версии.
        </p>
      </div>

      {/* Side-by-Side Hero Showcase: Left = Larger Combined Remotes Image · Right = Larger "Что внутри" Card + Telegram Link */}
      <div className="border-y border-white/10 py-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-[1.08fr_0.92fr] gap-3.5 sm:gap-4 items-stretch">
          {/* Left: Enlarged Combined Remotes Image */}
          <div
            className="relative min-h-[240px] sm:min-h-[280px] flex items-center justify-center rounded-2xl border border-white/10 overflow-hidden p-2.5 select-none"
            style={{
              background:
                'radial-gradient(ellipse 72% 72% at 50% 48%, rgba(239, 68, 68, 0.24) 0%, rgba(245, 158, 11, 0.15) 55%, rgba(7, 9, 14, 0.92) 100%)',
            }}
          >
            <img
              src={imgFallback ? COMBINED_REMOTES_ROOT_SRC : COMBINED_REMOTES_REL_SRC}
              alt="Премиум пульты СГУ: CHE K13, ING 06, DAG 05 и другие модели"
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setImgFallback(true)}
              draggable={false}
              className="w-full h-auto max-h-[300px] sm:max-h-[340px] scale-[1.06] object-contain drop-shadow-[0_14px_26px_rgba(0,0,0,0.9)] pointer-events-none"
            />
          </div>

          {/* Right: Spacious Info Plaque with Larger Text + Sound Swap & TikTok/Real Hazard Sounds Info + Telegram Link */}
          <div className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-400/35 bg-[#0b0e17]/95 p-4 sm:p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_12px_28px_rgba(0,0,0,0.65)]">
            <div className="space-y-2.5 min-w-0">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11.5px] sm:text-xs font-semibold uppercase tracking-[0.14em] text-red-400">
                  Что внутри
                </span>
                <span className="text-[10.5px] font-hardware text-amber-300/95 uppercase">
                  VIP · База
                </span>
              </div>

              <ul className="space-y-2.5 text-[13px] sm:text-[14px] text-white/90 leading-snug list-none m-0 p-0">
                <li className="flex items-start gap-2">
                  <span className="text-amber-400 font-bold shrink-0" aria-hidden="true">›</span>
                  <span>
                    <strong className="text-white">Множество пультов</strong> в одном доступе —{' '}
                    <span className="text-red-300 font-semibold">CHE K13</span>,{' '}
                    <span className="text-amber-300 font-semibold">ING 06</span>,{' '}
                    <span className="text-emerald-300 font-semibold">DAG 05</span> и остальные VIP-модели.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-red-400 font-bold shrink-0" aria-hidden="true">›</span>
                  <span>
                    <strong className="text-white">Гибкая замена звуков на любую кнопку:</strong> прямо на пульте можно менять или переставлять звук под каждую кнопку.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-amber-400 font-bold shrink-0" aria-hidden="true">›</span>
                  <span>
                    <strong className="text-white">Эксклюзивные звуки</strong>, которых нет в базовых моделях —{' '}
                    <span className="text-amber-200 font-medium">те самые звуки из видео TikTok и реальных СГУ Hazard</span> + загрузка своих треков.
                  </span>
                </li>
              </ul>
            </div>

            <a
              href={TELEGRAM_CHANNEL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="group w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-2xl border border-[#38bdf8]/40 bg-[#38bdf8]/[0.10] hover:bg-[#38bdf8]/[0.18] text-white no-underline transition-colors active:scale-[0.99]"
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[#38bdf8]/15 border border-[#38bdf8]/35 flex items-center justify-center shrink-0">
                  <TelegramIcon className="w-4.5 h-4.5 text-[#38bdf8]" />
                </span>
                <span className="min-w-0 text-left">
                  <span className="block text-[13.5px] font-semibold text-white leading-tight">
                    Послушать все звуки в Telegram
                  </span>
                  <span className="block text-[11px] text-sky-200/85 mt-0.5 leading-snug">
                    Канал @alpanhazard — примеры звуков Премиум СГУ
                  </span>
                </span>
              </span>
              <span
                className="text-sm font-bold text-amber-300 group-hover:translate-x-0.5 transition-transform shrink-0"
                aria-hidden="true"
              >
                ↗
              </span>
            </a>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] uppercase tracking-[0.12em]">
          <span className="font-hardware text-white/90">
            <span className="text-red-400">CHE K13</span> ·{' '}
            <span className="text-amber-300">ING 06</span> ·{' '}
            <span className="text-emerald-300">DAG 05</span> · и другие
          </span>
          <span className="text-[10.5px] font-medium text-amber-300">
            {vipUnlocked ? 'Доступ открыт' : 'Выбери любой 1 способ ниже'}
          </span>
        </div>
      </div>

      {/* How to Get Access — 3 Independent Alternative Ways ("ИЛИ ... ИЛИ ... ИЛИ") */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-amber-300 m-0">
            3 способа получить Премиум · выбери любой один
          </p>
          <span className="text-[11px] text-white/60">
            Не по очереди — достаточно одного варианта
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Option 1 */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-amber-300">
                  Способ 1
                </span>
                <span className="text-[10.5px] text-white/50">Быстрее всего</span>
              </div>
              <h4 className="font-display text-[14px] font-semibold text-white m-0 leading-snug">
                Купить подписку VPN самому
              </h4>
              <p className="text-[12.5px] text-white/75 leading-relaxed m-0">
                Оформи подписку в{' '}
                <a
                  href={BOT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-amber-300 no-underline hover:underline"
                >
                  @AlpanVPNrobot
                </a>
                , сделай скриншоты оплаты и профиля и отправь админу{' '}
                <a
                  href={SUPPORT_TG_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-amber-300 no-underline hover:underline"
                >
                  @aitral
                </a>{' '}
                со своим 6-значным ID.
              </p>
            </div>
            <a
              href={BOT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11.5px] font-semibold text-amber-300 hover:text-white no-underline inline-flex items-center gap-1 pt-1"
            >
              <span>Открыть @AlpanVPNrobot</span>
              <span aria-hidden="true">↗</span>
            </a>
          </div>

          {/* Option 2 */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-amber-300">
                  ИЛИ · Способ 2
                </span>
                <span className="mono-nums text-[10.5px] font-medium text-amber-200/90">
                  {clampedRefs} / 3 друга
                </span>
              </div>
              <h4 className="font-display text-[14px] font-semibold text-white m-0 leading-snug">
                Привести 3 друзей (бесплатно)
              </h4>
              <p className="text-[12.5px] text-white/75 leading-relaxed m-0">
                Отправь свою ссылку друзьям — засчитывается только друг, который{' '}
                <strong className="text-white">купил подписку VPN</strong>. Когда наберётся 3 оплативших, напиши{' '}
                <a
                  href={SUPPORT_TG_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-amber-300 no-underline hover:underline"
                >
                  @aitral
                </a>{' '}
                со скринами и своим ID.
              </p>
            </div>
            <span className="text-[11px] text-white/60 pt-1">
              Самому покупать не нужно · {clampedRefs} из 3
            </span>
          </div>

          {/* Option 3 */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-rose-300">
                  ИЛИ · Способ 3
                </span>
                <span className="text-[10.5px] text-white/50">TikTok</span>
              </div>
              <h4 className="font-display text-[14px] font-semibold text-white m-0 leading-snug">
                Видео в TikTok (без покупок)
              </h4>
              <p className="text-[12.5px] text-white/75 leading-relaxed m-0">
                Сними видео с нашими СГУ и оставь ссылку{' '}
                <span className="text-amber-200 break-all">{SITE_URL}</span> в описании:
                <span className="block mt-1 text-white/90">
                  · <strong className="text-amber-300">15 000 просм.</strong> — Премиум бесплатно
                </span>
                <span className="block text-white/90">
                  · <strong className="text-red-400">30 000 просм.</strong> — ещё 1 мес. VPN бесплатно
                </span>
              </p>
            </div>
            <a
              href={SUPPORT_TG_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11.5px] font-semibold text-amber-300 hover:text-white no-underline inline-flex items-center gap-1 pt-1"
            >
              <span>Вопросы и скрины → @aitral</span>
              <span aria-hidden="true">↗</span>
            </a>
          </div>
        </div>
      </div>

      {/* Quiet Free Tier Caption + Red/Gold Referral Progress Bar */}
      <div className="space-y-3 pt-1">
        <p className="text-[12px] text-[var(--muted)] leading-relaxed m-0">
          Бесплатно: Hazard 7007, HAZARD ALPAN, Элина Смерч, Грач МД. Работают сразу
        </p>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[12px] text-white/80">
            <span>Друзья с подпиской VPN</span>
            <span className="mono-nums font-semibold text-amber-300">{clampedRefs} из 3</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-red-500 to-amber-400 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Primary Red-Gold CTA + Referral Copy / ID Actions */}
      <div className="flex flex-wrap items-center gap-3 pt-1">
        {vipUnlocked && vipUrl ? (
          <a
            href={vipUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-premium-cta flex-1 min-w-[190px]"
          >
            <span>Открыть закрытый сайт</span>
            <span aria-hidden="true">↗</span>
          </a>
        ) : inSettings && onCopyReferralLink ? (
          <button
            type="button"
            onClick={onCopyReferralLink}
            className="btn-premium-cta flex-1 min-w-[190px]"
          >
            <span>{copiedRefLink ? 'Ссылка скопирована' : 'Скопировать ссылку для друзей'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onGoToSettings}
            className="btn-premium-cta flex-1 min-w-[190px]"
          >
            <span>Получить доступ</span>
            <span aria-hidden="true">↗</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => void handleCopyId()}
          className="btn-secondary whitespace-nowrap shrink-0"
        >
          <span>{copiedId ? 'ID скопирован' : 'Скопировать ID'}</span>
        </button>

        {!inSettings && onCopyReferralLink && (
          <button
            type="button"
            onClick={onCopyReferralLink}
            className="btn-secondary whitespace-nowrap shrink-0"
          >
            <span>{copiedRefLink ? 'Ссылка скопирована' : 'Ссылка для друзей'}</span>
          </button>
        )}

        {vipUnlocked && vipUrl && !inSettings && (
          <button
            type="button"
            onClick={onGoToSettings}
            className="btn-secondary whitespace-nowrap shrink-0"
          >
            <span>В Настройки</span>
          </button>
        )}
      </div>

      {/* Full Website & Channel Footer Strip */}
      <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <a
          href={SITE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-white/60 hover:text-amber-300 hover:underline no-underline whitespace-nowrap"
        >
          {SITE_URL}
        </a>
        <a
          href={TELEGRAM_CHANNEL_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-medium text-amber-300 hover:text-white hover:underline no-underline whitespace-nowrap"
        >
          <TelegramIcon className="w-3.5 h-3.5 text-[#38bdf8] shrink-0" />
          <span>{TELEGRAM_CHANNEL_URL}</span>
        </a>
      </div>
    </article>
  );
};
