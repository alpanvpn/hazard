import type { SirenMode } from '../audio/sirenEngine';

export type SguSystemId = 'hazard' | 'hazard_alpan' | 'elina' | 'grach';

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
  speed: number;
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
    hint: '540–1760 Гц · рупорный разгон',
    config: {
      presetId: 'standard',
      fMin: 540,
      fMax: 1760,
      speed: 1.0,
      steps: [540, 1760],
      transition: 'glide',
    },
  },
  {
    id: 'wave_600_1000_800_1200',
    label: '600→1000→800→1200',
    hint: 'Волна по точкам',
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
    label: 'Патруль 650–1550',
    hint: 'Быстрая волна',
    config: {
      presetId: 'patrol_650_1400',
      fMin: 650,
      fMax: 1550,
      speed: 1.4,
      steps: [650, 1280, 780, 1550],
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
    hint: '580 → 1300 → 850 → 1720',
    config: {
      presetId: 'double_peak',
      fMin: 580,
      fMax: 1720,
      speed: 1.35,
      steps: [580, 1300, 850, 1720],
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

export const SGU_SYSTEMS: Record<SguSystemId, SguSystemSpec> = {
  hazard: {
    id: 'hazard',
    name: 'Premier Hazard 7007',
    shortName: 'HAZARD 7007',
    brandTop: 'PREMIER',
    brandBottom: 'HAZARD',
    modelCode: '7007',
    tagline: 'WAIL · YELP · HILO · MAN · HORN · PA · RADIO',
    accentColor: '#d8ceff',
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
  hazard_alpan: {
    id: 'hazard_alpan',
    name: 'HAZARD ALPAN',
    shortName: 'HAZARD ALPAN',
    brandTop: 'Alpan VPN',
    brandBottom: 'HAZARD',
    modelCode: 'ALPAN',
    tagline: 'Орёл · WOLF · MAN · HORN · PULSAR',
    accentColor: '#d8ceff',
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
  elina: {
    id: 'elina',
    name: 'Элина Смерч-200',
    shortName: 'СМЕРЧ-200',
    brandTop: 'ПК ЭЛИНА',
    brandBottom: 'СМЕРЧ',
    modelCode: '200',
    tagline: 'Манипулятор Смерч · MANUAL · AIR-HORN · СВЕТ',
    accentColor: '#d8ceff',
    manLabel: 'MANUAL',
    hornLabel: 'AIR-HORN',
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
    name: 'Грач МД-200',
    shortName: 'ГРАЧ МД',
    brandTop: 'ЭЛЕКТ',
    brandBottom: 'ГРАЧ',
    modelCode: 'МД',
    tagline: 'Тангента Элект · КРЯК · СИРЕНА · PULSAR · ГГС',
    accentColor: '#d8ceff',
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
  SGU_SYSTEMS.hazard_alpan,
  SGU_SYSTEMS.elina,
  SGU_SYSTEMS.grach,
];

export const COMBINED_PREMIUM_IMAGE_REL =
  'assets/aistudio/Combining_remote_controls_in_image_71253a1d_2K-Photoroom_5b1d9a71.png';
export const COMBINED_PREMIUM_IMAGE_ROOT =
  '/assets/aistudio/Combining_remote_controls_in_image_71253a1d_2K-Photoroom_5b1d9a71.png';
