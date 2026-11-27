export type LightingPresetId = 'blueHour' | 'midnight' | 'heavySnow' | 'clearWinter';

export interface LightingPresetConfig {
  id: LightingPresetId;
  label: string;
  subtitle: string;
  skyZenith: string;
  skyMid: string;
  skyHorizon: string;
  skyCloudGlow: number;
  moonDiskVisibility: number;
  starVisibility: number;
  milkyWayStrength: number;
  townGlowStrength: number;
  moonColor: string;
  moonIntensity: number;
  moonPosition: [number, number, number];
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  envMapIntensity: number;
  lightMapIntensity: number;
  fogColor: string;
  fogDensity: number;
  lanternColor: string;
  lanternIntensityScale: number;
  windowEmissiveScale: number;
  haloOpacityScale: number;
  snowfallDefault: number;
  windStrength: number;
  steamDefault: number;
  waterDeepColor: string;
  waterReflectionStrength: number;
  bloomThreshold: number;
  bloomIntensity: number;
  exposureEV: number;
  shadowTint: [number, number, number];
  highlightTint: [number, number, number];
  saturation: number;
  contrast: number;
}

/**
 * Four independently art-directed lighting presets — each adjusts true sky,
 * directional/ambient lights, fog, snowfall, scattering halos, water tint & exposure
 * rather than applying a cheap screen filter.
 */
export const LIGHTING_PRESETS: Record<LightingPresetId, LightingPresetConfig> = {
  blueHour: {
    id: 'blueHour',
    label: '藍調時刻',
    subtitle: 'Blue Hour — 深冬微光與暖金燈火',
    skyZenith: '#071124',
    skyMid: '#122544',
    skyHorizon: '#233c61',
    skyCloudGlow: 0.42,
    moonDiskVisibility: 0.78,
    starVisibility: 0.26,
    milkyWayStrength: 0.0,
    townGlowStrength: 0.42,
    moonColor: '#98bce8',
    moonIntensity: 1.05,
    moonPosition: [6.5, 25.0, -54.0],
    hemiSkyColor: '#446ca6',
    hemiGroundColor: '#48372c',
    hemiIntensity: 0.88,
    envMapIntensity: 0.74,
    lightMapIntensity: 0.76,
    fogColor: '#132238',
    fogDensity: 0.014,
    lanternColor: '#ffad52',
    lanternIntensityScale: 1.0,
    windowEmissiveScale: 1.0,
    haloOpacityScale: 0.85,
    snowfallDefault: 0.58,
    windStrength: 0.45,
    steamDefault: 0.72,
    waterDeepColor: '#071322',
    waterReflectionStrength: 0.88,
    bloomThreshold: 1.28,
    bloomIntensity: 0.34,
    exposureEV: 0.02,
    shadowTint: [0.92, 0.97, 1.08],
    highlightTint: [1.05, 1.0, 0.94],
    saturation: 1.04,
    contrast: 1.05,
  },
  midnight: {
    id: 'midnight',
    label: '深夜濃墨',
    subtitle: 'Midnight — 靜謐黑夜與高對比暖火',
    skyZenith: '#02050c',
    skyMid: '#070e1d',
    skyHorizon: '#0e192b',
    skyCloudGlow: 0.14,
    moonDiskVisibility: 0.95,
    starVisibility: 0.88,
    milkyWayStrength: 0.24,
    townGlowStrength: 0.54,
    moonColor: '#6d8fc2',
    moonIntensity: 0.36,
    moonPosition: [5.0, 29.0, -52.0],
    hemiSkyColor: '#213a62',
    hemiGroundColor: '#2c221d',
    hemiIntensity: 0.42,
    envMapIntensity: 0.36,
    lightMapIntensity: 0.52,
    fogColor: '#070d18',
    fogDensity: 0.017,
    lanternColor: '#ff9c3e',
    lanternIntensityScale: 1.32,
    windowEmissiveScale: 1.18,
    haloOpacityScale: 1.05,
    snowfallDefault: 0.36,
    windStrength: 0.25,
    steamDefault: 0.55,
    waterDeepColor: '#030811',
    waterReflectionStrength: 0.96,
    bloomThreshold: 1.08,
    bloomIntensity: 0.58,
    exposureEV: -0.18,
    shadowTint: [0.9, 0.94, 1.06],
    highlightTint: [1.08, 0.99, 0.9],
    saturation: 1.06,
    contrast: 1.12,
  },
  heavySnow: {
    id: 'heavySnow',
    label: '大雪紛飛',
    subtitle: 'Heavy Snow — 暴雪散射與低能見度',
    skyZenith: '#141f30',
    skyMid: '#213147',
    skyHorizon: '#354962',
    skyCloudGlow: 0.72,
    moonDiskVisibility: 0.18,
    starVisibility: 0.0,
    milkyWayStrength: 0.0,
    townGlowStrength: 0.60,
    moonColor: '#a7bdd9',
    moonIntensity: 0.65,
    moonPosition: [8.0, 25.0, -48.0],
    hemiSkyColor: '#526d90',
    hemiGroundColor: '#3d3c44',
    hemiIntensity: 0.96,
    envMapIntensity: 0.58,
    lightMapIntensity: 0.82,
    fogColor: '#243448',
    fogDensity: 0.029,
    lanternColor: '#ffb560',
    lanternIntensityScale: 1.18,
    windowEmissiveScale: 1.08,
    haloOpacityScale: 1.48,
    snowfallDefault: 1.0,
    windStrength: 1.0,
    steamDefault: 0.85,
    waterDeepColor: '#0c1826',
    waterReflectionStrength: 0.72,
    bloomThreshold: 1.05,
    bloomIntensity: 0.56,
    exposureEV: 0.08,
    shadowTint: [0.95, 0.98, 1.05],
    highlightTint: [1.04, 1.01, 0.96],
    saturation: 0.96,
    contrast: 1.0,
  },
  clearWinter: {
    id: 'clearWinter',
    label: '冷冽晴夜',
    subtitle: 'Clear Winter Night — 清透空氣與柔和月光',
    skyZenith: '#050c1a',
    skyMid: '#0d1d38',
    skyHorizon: '#183054',
    skyCloudGlow: 0.18,
    moonDiskVisibility: 1.0,
    starVisibility: 1.0,
    milkyWayStrength: 0.36,
    townGlowStrength: 0.26,
    moonColor: '#b7d4fa',
    moonIntensity: 1.42,
    moonPosition: [7.5, 28.0, -55.0],
    hemiSkyColor: '#476ea8',
    hemiGroundColor: '#36323a',
    hemiIntensity: 0.76,
    envMapIntensity: 0.78,
    lightMapIntensity: 0.76,
    fogColor: '#0e1b30',
    fogDensity: 0.007,
    lanternColor: '#ffaa4e',
    lanternIntensityScale: 0.94,
    windowEmissiveScale: 0.96,
    haloOpacityScale: 0.58,
    snowfallDefault: 0.14,
    windStrength: 0.15,
    steamDefault: 0.44,
    waterDeepColor: '#05101f',
    waterReflectionStrength: 0.92,
    bloomThreshold: 1.18,
    bloomIntensity: 0.42,
    exposureEV: 0.1,
    shadowTint: [0.91, 0.97, 1.1],
    highlightTint: [1.03, 1.0, 0.95],
    saturation: 1.06,
    contrast: 1.08,
  },
};

export const DEFAULT_LIGHTING_PRESET: LightingPresetId = 'blueHour';
