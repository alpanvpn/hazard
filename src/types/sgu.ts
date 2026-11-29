import type { SirenMode } from '../audio/sirenEngine';

export type SguSystemId =
  | 'hazard'
  | 'hazard_silver'
  | 'hazard_alpan'
  | 'k13'
  | 'elina'
  | 'grach';

export type ManPresetId =
  | 'standard'
  | 'wave_600_1000_800_1200'
  | 'rhythm_600_800_600_1200'
  | 'patrol_650_1400'
  | 'bass_480_1150'
  | 'double_peak'
  | 'custom';

export type ManTransitionStyle = 'glide' | 'step';

export interface ManPresetConfig {
  presetId: ManPresetId;
  fMin: number;
  fMax: number;
  speed: number; // 0.5 .. 2.5 multiplier (1.0 = standard 2.15s up / 2.35s down)
  steps: number[];
  transition: ManTransitionStyle;
}

export interface ManPresetMeta {
  id: ManPresetId;
  label: string;
  hint: string;
  config: ManPresetConfig;
}

export const MAN_PRESETS: ManPresetMeta[] = [
  {
    id: 'standard',
    label: 'Стандарт',
    hint: '505–1785 Гц · >350 мс → PULSAR',
    config: {
      presetId: 'standard',
      fMin: 505,
      fMax: 1785,
      speed: 1.0,
      steps: [505, 1785],
      transition: 'glide',
    },
  },
  {
    id: 'wave_600_1000_800_1200',
    label: '600→1000→800→1200',
    hint: 'Перелив сирены по точкам',
    config: {
      presetId: 'wave_600_1000_800_1200',
      fMin: 600,
      fMax: 1200,
      speed: 1.45,
      steps: [600, 1000, 800, 1200, 800],
      transition: 'glide',
    },
  },
  {
    id: 'rhythm_600_800_600_1200',
    label: '600–800–600–1200',
    hint: 'Быстрые ступеньки',
    config: {
      presetId: 'rhythm_600_800_600_1200',
      fMin: 600,
      fMax: 1200,
      speed: 1.65,
      steps: [600, 800, 600, 1200],
      transition: 'step',
    },
  },
  {
    id: 'patrol_650_1400',
    label: 'Патруль 650–1400',
    hint: 'Быстрая волна',
    config: {
      presetId: 'patrol_650_1400',
      fMin: 650,
      fMax: 1400,
      speed: 1.4,
      steps: [650, 1250, 780, 1400],
      transition: 'glide',
    },
  },
  {
    id: 'bass_480_1150',
    label: 'Низкий 480–1150',
    hint: 'Глубокий бас рупора',
    config: {
      presetId: 'bass_480_1150',
      fMin: 480,
      fMax: 1150,
      speed: 1.15,
      steps: [480, 1150, 620, 980],
      transition: 'glide',
    },
  },
  {
    id: 'double_peak',
    label: 'Двойной пик',
    hint: '580 → 1300 → 850 → 1650',
    config: {
      presetId: 'double_peak',
      fMin: 580,
      fMax: 1650,
      speed: 1.35,
      steps: [580, 1300, 850, 1650],
      transition: 'glide',
    },
  },
];

export const DEFAULT_MAN_CONFIG: ManPresetConfig = MAN_PRESETS[0].config;

export interface SguSystemSpec {
  id: SguSystemId;
  name: string;
  shortName: string;
  brandTop: string;
  brandBottom: string;
  modelCode: string;
  tagline: string;
  accentColor: string;
  manLabel: string;
  hornLabel: string;
  pttLabel: string;
  modes: Array<{
    mode: SirenMode;
    label: string;
  }>;
}

/**
 * Единый массив кнопок пульта K-13 (по видео 2: 2 квадратные кнопки сверху,
 * тонкая белая линия-разделитель, 3 квадратные кнопки снизу + круглая кнопка PULSAR справа).
 */
export interface K13ButtonConfig {
  id: 'short' | 'horn' | 'pulsar' | 'siren' | 'manual' | 'mode';
  label: string;
  row: 'top' | 'bottom';
  col: 1 | 2 | 3 | 4;
  action: 'short' | 'horn' | 'pulsar' | 'siren' | 'manual' | 'mode';
  shape: 'square' | 'round';
}

export const K13_BUTTONS: K13ButtonConfig[] = [
  { id: 'short', label: 'SHORT', row: 'top', col: 1, action: 'short', shape: 'square' },
  { id: 'horn', label: 'HORN', row: 'top', col: 2, action: 'horn', shape: 'square' },
  { id: 'siren', label: 'SIREN', row: 'bottom', col: 1, action: 'siren', shape: 'square' },
  { id: 'manual', label: 'MANUAL', row: 'bottom', col: 2, action: 'manual', shape: 'square' },
  { id: 'mode', label: 'MODE', row: 'bottom', col: 3, action: 'mode', shape: 'square' },
  { id: 'pulsar', label: 'PULSAR', row: 'bottom', col: 4, action: 'pulsar', shape: 'round' },
];

export const SGU_SYSTEMS: Record<SguSystemId, SguSystemSpec> = {
  hazard: {
    id: 'hazard',
    name: 'Premier Hazard 7007',
    shortName: 'HAZARD 7007',
    brandTop: 'PREMIER',
    brandBottom: 'HAZARD',
    modelCode: '7007',
    tagline: 'Классический чёрный корпус · 2 крутилки · MAN / PULSAR / HORN',
    accentColor: '#eab308',
    manLabel: 'MAN',
    hornLabel: 'HORN',
    pttLabel: 'PTT',
    modes: [
      { mode: 'standby', label: 'STANDBY' },
      { mode: 'hilo', label: 'HILO' },
      { mode: 'yelp', label: 'YELP' },
      { mode: 'wail', label: 'WAIL' },
      { mode: 'pa', label: 'PA' },
      { mode: 'radio', label: 'RADIO' },
    ],
  },
  hazard_silver: {
    id: 'hazard_silver',
    name: 'Hazard 7007 (Silver Metal)',
    shortName: 'HAZARD SILVER',
    brandTop: 'HAZARD',
    brandBottom: '7007',
    modelCode: '7007',
    tagline: 'Серебристый металл · Hazard 7007 · Оригинал / Аналог',
    accentColor: '#ff7a18',
    manLabel: 'MAN',
    hornLabel: 'HORN',
    pttLabel: 'PTT',
    modes: [
      { mode: 'hilo', label: 'HILO' },
      { mode: 'yelp', label: 'YELP' },
      { mode: 'wail', label: 'WAIL' },
      { mode: 'standby', label: 'STBY' },
      { mode: 'pa', label: 'PA' },
      { mode: 'radio', label: 'RADIO' },
    ],
  },
  hazard_alpan: {
    id: 'hazard_alpan',
    name: 'HAZARD ALPAN',
    shortName: 'HAZARD ALPAN',
    brandTop: 'Alpan VPN',
    brandBottom: 'HAZARD',
    modelCode: '7007',
    tagline: 'Чёрно-красный корпус · Орёл Alpan · WOLF / MAN / HORN / PULSAR',
    accentColor: '#ef4444',
    manLabel: 'MAN',
    hornLabel: 'HORN',
    pttLabel: 'PTT',
    modes: [
      { mode: 'standby', label: 'STANDBY' },
      { mode: 'wail', label: 'WAIL' },
      { mode: 'yelp', label: 'YELP' },
      { mode: 'hilo', label: 'HILO' },
      { mode: 'pa', label: 'PA' },
      { mode: 'radio', label: 'RADIO' },
    ],
  },
  k13: {
    id: 'k13',
    name: 'СГУ «K-13» (ГИБДД)',
    shortName: 'СГУ K-13',
    brandTop: 'ГИБДД',
    brandBottom: 'K-13',
    modelCode: 'K-13',
    tagline: 'Матовый корпус · SHORT · HORN · PULSAR · SIREN · MANUAL · MODE',
    accentColor: '#f59e0b',
    manLabel: 'MANUAL',
    hornLabel: 'HORN',
    pttLabel: 'ГГС',
    modes: [
      { mode: 'standby', label: 'ВЫКЛ' },
      { mode: 'wail', label: 'WAIL' },
      { mode: 'yelp', label: 'YELP' },
      { mode: 'hilo', label: 'HILO' },
      { mode: 'phaser', label: 'PULSAR' },
      { mode: 'pa', label: 'PA' },
    ],
  },
  elina: {
    id: 'elina',
    name: 'СГУ «Элина Смерч»',
    shortName: 'ЭЛИНА СМЕРЧ',
    brandTop: 'ПК ЭЛИНА',
    brandBottom: 'СМЕРЧ',
    modelCode: '200ВТ',
    tagline: 'Оригинальные заводские записи ПК «Элина» · WAIL / YELP / HILO / AIR HORN',
    accentColor: '#38bdf8',
    manLabel: 'MAN',
    hornLabel: 'AIR HORN',
    pttLabel: 'ГГС',
    modes: [
      { mode: 'standby', label: 'STANDBY' },
      { mode: 'hilo', label: 'HILO' },
      { mode: 'yelp', label: 'YELP' },
      { mode: 'wail', label: 'WAIL' },
      { mode: 'pa', label: 'PA' },
      { mode: 'radio', label: 'RADIO' },
    ],
  },
  grach: {
    id: 'grach',
    name: 'СГУ «Грач» (Элект)',
    shortName: 'СГУ ГРАЧ',
    brandTop: 'ЭЛЕКТ',
    brandBottom: 'ГРАЧ',
    modelCode: 'МД-200',
    tagline: 'Реальные записи СГУ ДПС · низкий «кряк», WAIL, YELP и PULSAR',
    accentColor: '#f87171',
    manLabel: 'РУЧН',
    hornLabel: 'КРЯК',
    pttLabel: 'ГГС',
    modes: [
      { mode: 'standby', label: 'ВЫКЛ' },
      { mode: 'phaser', label: 'PULSAR' },
      { mode: 'yelp', label: 'YELP' },
      { mode: 'wail', label: 'WAIL' },
      { mode: 'pa', label: 'PA' },
      { mode: 'radio', label: 'RADIO' },
    ],
  },
};

export const SGU_LIST: SguSystemSpec[] = [
  SGU_SYSTEMS.hazard,
  SGU_SYSTEMS.hazard_silver,
  SGU_SYSTEMS.hazard_alpan,
  SGU_SYSTEMS.k13,
  SGU_SYSTEMS.elina,
  SGU_SYSTEMS.grach,
];
