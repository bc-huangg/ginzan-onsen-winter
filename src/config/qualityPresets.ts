export type QualityTier = 'cinema' | 'ultra' | 'high' | 'medium';

export interface QualityPresetConfig {
  id: QualityTier;
  label: string;
  description: string;
  maxDpr: number;
  multisampling: number;
  useSmaa: boolean;
  aoEnabled: boolean;
  aoHalfRes: boolean;
  aoSamples: number;
  shadowMapSize: number;
  riverReflectionScale: number;
  maxDynamicPointLights: number;
  snowParticleCount: number;
  steamParticleCount: number;
  maxTextureAnisotropy: number;
  maxCaptureWidth: number;
  vramBudgetMB: number;
  targetDrawCalls: number;
}

/**
 * Calibrated for NVIDIA RTX 2060 SUPER (8 GB VRAM):
 * - Ultra is default real-time tier (DPR capped at 1.5, half-res N8AO for steady 45-60 FPS)
 * - Cinema unlocks full-res N8AO, DPR 2.0, higher reflection scale & denser particles
 */
export const QUALITY_PRESETS: Record<QualityTier, QualityPresetConfig> = {
  cinema: {
    id: 'cinema',
    label: 'Cinema',
    description: '極致電影攝影畫質（完整 N8AO、高解析反射、2.0x DPR）',
    maxDpr: 2.0,
    multisampling: 4,
    useSmaa: false,
    aoEnabled: true,
    aoHalfRes: false,
    aoSamples: 16,
    shadowMapSize: 2048,
    riverReflectionScale: 0.75,
    maxDynamicPointLights: 24,
    snowParticleCount: 16000,
    steamParticleCount: 260,
    maxTextureAnisotropy: 16,
    maxCaptureWidth: 3840,
    vramBudgetMB: 3400,
    targetDrawCalls: 260,
  },
  ultra: {
    id: 'ultra',
    label: 'Ultra',
    description: '預設即時頂級畫質（1.5x DPR、MSAA 2x、半解析 N8AO，針對 RTX 2060S+ 平衡）',
    maxDpr: 1.5,
    multisampling: 2,
    useSmaa: false,
    aoEnabled: true,
    aoHalfRes: true,
    aoSamples: 8,
    shadowMapSize: 2048,
    riverReflectionScale: 0.45,
    maxDynamicPointLights: 16,
    snowParticleCount: 10000,
    steamParticleCount: 200,
    maxTextureAnisotropy: 8,
    maxCaptureWidth: 3840,
    vramBudgetMB: 2200,
    targetDrawCalls: 220,
  },
  high: {
    id: 'high',
    label: 'High',
    description: '流暢高畫質（1.25x DPR、輕量 N8AO）',
    maxDpr: 1.25,
    multisampling: 0,
    useSmaa: true,
    aoEnabled: true,
    aoHalfRes: true,
    aoSamples: 6,
    shadowMapSize: 1024,
    riverReflectionScale: 0.35,
    maxDynamicPointLights: 10,
    snowParticleCount: 6500,
    steamParticleCount: 140,
    maxTextureAnisotropy: 4,
    maxCaptureWidth: 3840,
    vramBudgetMB: 1600,
    targetDrawCalls: 200,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    description: '高幀率效能優先（1.0x DPR、依賴烘焙 AO）',
    maxDpr: 1.0,
    multisampling: 0,
    useSmaa: true,
    aoEnabled: false,
    aoHalfRes: true,
    aoSamples: 0,
    shadowMapSize: 1024,
    riverReflectionScale: 0.25,
    maxDynamicPointLights: 6,
    snowParticleCount: 3500,
    steamParticleCount: 60,
    maxTextureAnisotropy: 2,
    maxCaptureWidth: 2560,
    vramBudgetMB: 1100,
    targetDrawCalls: 160,
  },
};

export const DEFAULT_QUALITY_TIER: QualityTier = 'ultra';

export interface DeviceCapabilitySample {
  coarsePointer?: boolean;
  maxTouchPoints?: number;
  viewportWidth?: number;
  deviceMemoryGB?: number;
}

/**
 * Detects primary touch-input devices safely in both browser and Node test environments.
 */
export function detectIsTouchDevice(env?: DeviceCapabilitySample): boolean {
  const win = typeof window !== 'undefined' ? window : undefined;
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }) : undefined;

  const coarsePointer =
    env?.coarsePointer ?? Boolean(win?.matchMedia?.('(pointer: coarse)')?.matches);
  const maxTouchPoints = env?.maxTouchPoints ?? (nav?.maxTouchPoints ?? 0);
  const viewportWidth = env?.viewportWidth ?? (win?.innerWidth ?? 1440);

  return coarsePointer || (maxTouchPoints > 0 && viewportWidth <= 1024);
}

/**
 * Automatically selects RTX 2060S-balanced 'ultra' on desktop and GPU/thermal-safe 'medium'
 * on touchphones, narrow viewports, or low-RAM mobile devices.
 */
export function detectInitialQualityTier(
  env?: DeviceCapabilitySample & { isTouch?: boolean }
): QualityTier {
  const win = typeof window !== 'undefined' ? window : undefined;
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }) : undefined;

  const isTouch = env?.isTouch ?? detectIsTouchDevice(env);
  const viewportWidth = env?.viewportWidth ?? (win?.innerWidth ?? 1440);
  const deviceMemoryGB = env?.deviceMemoryGB ?? nav?.deviceMemory;

  if (isTouch || viewportWidth <= 768 || (deviceMemoryGB !== undefined && deviceMemoryGB <= 4)) {
    return 'medium';
  }
  return DEFAULT_QUALITY_TIER;
}

/**
 * Photo Mode targets desktop screens; hide and disable it on touch/mobile viewports
 * so narrow screens stay focused on exploration and cinematic tour.
 */
export function isPhotoModeSupported(
  env?: DeviceCapabilitySample & { isTouch?: boolean }
): boolean {
  const win = typeof window !== 'undefined' ? window : undefined;
  const isTouch = env?.isTouch ?? detectIsTouchDevice(env);
  const viewportWidth = env?.viewportWidth ?? (win?.innerWidth ?? 1440);
  return !isTouch && viewportWidth > 768;
}

/**
 * Widens vertical FOV gracefully on portrait screens so narrow phones keep both
 * riverside ryokan facades and bridges framed without pinching the street.
 */
export function computeResponsiveExploreFov(baseFov: number, aspect: number): number {
  if (!Number.isFinite(aspect) || aspect >= 1) return baseFov;
  const clampedAspect = Math.max(0.42, aspect);
  return Math.min(76, Math.max(baseFov, baseFov + (1 - clampedAspect) * 42));
}
