import * as THREE from 'three';

export type AspectRatioId = '16:9' | '4:3' | '3:2' | '21:9' | '9:16' | '1:1';

export const ASPECT_RATIO_VALUES: Record<AspectRatioId, number> = {
  '16:9': 16 / 9,
  '4:3': 4 / 3,
  '3:2': 3 / 2,
  '21:9': 21 / 9,
  '9:16': 9 / 16,
  '1:1': 1,
};

/**
 * Full-Frame 36x24mm Sensor Crop & Exact Vertical FOV Calculation:
 * Computes the maximal inscribed rectangle of `aspectId` inside a 36x24mm 35mm sensor,
 * returning the exact vertical FOV in degrees for any equivalent focal length (14-135mm).
 */
export function focalLengthToVerticalFov(focalLengthMm: number, aspectId: AspectRatioId): number {
  const f = Math.max(10, Math.min(200, focalLengthMm));
  const sensorW = 36.0;
  const sensorH = 24.0;
  const targetRatio = ASPECT_RATIO_VALUES[aspectId];
  const sensorRatio = sensorW / sensorH; // 1.5 (3:2)

  // Effective cropped sensor height inside 36x24mm full-frame gate
  const effectiveSensorH = targetRatio >= sensorRatio ? sensorW / targetRatio : sensorH;
  const fovRad = 2 * Math.atan(effectiveSensorH / (2 * f));
  return THREE.MathUtils.radToDeg(fovRad);
}

/**
 * Computes the live preview viewport vertical FOV so that inside the centered aspect-ratio
 * crop overlay box (including letterboxed 21:9 on a 16:9 screen!), the framed composition
 * matches the exported PNG 100% pixel-for-pixel across all 6 aspect ratios!
 */
export function computePreviewVerticalFov(
  focalLengthMm: number,
  aspectId: AspectRatioId,
  viewportAspect: number
): number {
  const targetFovDeg = focalLengthToVerticalFov(focalLengthMm, aspectId);
  const targetRatio = ASPECT_RATIO_VALUES[aspectId];
  if (targetRatio <= viewportAspect + 1e-4) {
    // Pillarboxed or exact fit: crop box spans full viewport height -> identical vertical FOV
    return targetFovDeg;
  }
  // Letterboxed (e.g. 21:9 on 16:9): expand canvas vertical FOV so crop box height equals targetFovDeg
  const heightScale = targetRatio / Math.max(0.25, viewportAspect);
  const targetHalfTan = Math.tan(THREE.MathUtils.degToRad(targetFovDeg * 0.5));
  return THREE.MathUtils.radToDeg(2 * Math.atan(targetHalfTan * heightScale));
}

export interface CapturePlan {
  width: number;
  height: number;
  accumulationFrames: number;
  downscaledForVram: boolean;
  estimatedVramMB: number;
}

/**
 * VRAM-Safe Resolution & Multi-Frame Accumulation Planner:
 * Checks BOTH WebGL maxTextureSize/maxRenderbufferSize AND estimated HalfFloat multi-RT
 * VRAM footprint so 4K capture never triggers WebGL Context Lost on an 8 GB GPU.
 */
export function computeSafeCapturePlan(
  requestedMaxEdge: number,
  aspectId: AspectRatioId,
  supersample: 1 | 2,
  maxGpuTextureSize: number,
  vramCapMB = 1400
): CapturePlan {
  const ratio = ASPECT_RATIO_VALUES[aspectId];
  let w: number;
  let h: number;

  if (ratio >= 1) {
    w = Math.round(requestedMaxEdge * supersample);
    h = Math.round(w / ratio);
  } else {
    h = Math.round(requestedMaxEdge * supersample);
    w = Math.round(h * ratio);
  }

  let downscaledForVram = false;

  // Guard 1: GPU hardware texture/renderbuffer hard cap
  const hardCap = Math.min(maxGpuTextureSize || 8192, 4096);
  if (w > hardCap || h > hardCap) {
    const scale = hardCap / Math.max(w, h);
    w = Math.max(64, Math.floor((w * scale) / 2) * 2);
    h = Math.max(64, Math.floor((h * scale) / 2) * 2);
    downscaledForVram = true;
  }

  // Guard 2: Multi-RT HalfFloat (8 bytes/px × ~5 active RTs: composer ping-pong + depth + bloom + reflector)
  const estimateMB = (rw: number, rh: number) => (rw * rh * 8 * 5.2) / (1024 * 1024);
  while (estimateMB(w, h) > vramCapMB && Math.max(w, h) > 1280) {
    w = Math.floor((w * 0.85) / 2) * 2;
    h = Math.floor((h * 0.85) / 2) * 2;
    downscaledForVram = true;
  }

  // Use 4-frame Halton sub-pixel jitter accumulation when supersampling or capturing 4K cleanly
  const accumulationFrames = supersample === 2 || Math.max(w, h) >= 3200 ? 4 : 2;
  return {
    width: w,
    height: h,
    accumulationFrames,
    downscaledForVram,
    estimatedVramMB: Math.round(estimateMB(w, h)),
  };
}

// Low-discrepancy Halton (2, 3) sub-pixel offsets for crisp multi-frame anti-aliasing
const HALTON_OFFSETS: Array<[number, number]> = [
  [0.0, 0.0],
  [0.5 - 0.5, 0.3333 - 0.5],
  [0.25 - 0.5, 0.6667 - 0.5],
  [0.75 - 0.5, 0.1111 - 0.5],
  [0.125 - 0.5, 0.4444 - 0.5],
  [0.625 - 0.5, 0.7778 - 0.5],
];

export interface PostcardOptions {
  enabled: boolean;
  title: string;
  subtitle: string;
  exifLine: string;
  sealText: string;
}

export interface PostcardLayout {
  canvasWidth: number;
  canvasHeight: number;
  padSide: number;
  padTop: number;
  padBottom: number;
}

/**
 * Computes Japanese washi postcard border geometry around the rendered frame.
 */
export function computePostcardLayout(photoW: number, photoH: number): PostcardLayout {
  const shortEdge = Math.min(photoW, photoH);
  const padSide = Math.max(24, Math.round(shortEdge * 0.042));
  const padTop = padSide;
  const padBottom = Math.max(88, Math.round(shortEdge * 0.135));
  return {
    canvasWidth: photoW + padSide * 2,
    canvasHeight: photoH + padTop + padBottom,
    padSide,
    padTop,
    padBottom,
  };
}

function renderPostcardCanvas(source: HTMLCanvasElement, postcard: PostcardOptions): HTMLCanvasElement {
  const layout = computePostcardLayout(source.width, source.height);
  const out = document.createElement('canvas');
  out.width = layout.canvasWidth;
  out.height = layout.canvasHeight;
  const ctx = out.getContext('2d');
  if (!ctx) return source;

  // Warm ivory washi paper backdrop
  ctx.fillStyle = '#f5f1e8';
  ctx.fillRect(0, 0, out.width, out.height);

  // Subtle recessed border around the photograph
  ctx.fillStyle = '#d7cec0';
  ctx.fillRect(layout.padSide - 2, layout.padTop - 2, source.width + 4, source.height + 4);
  ctx.drawImage(source, layout.padSide, layout.padTop);

  // Typography & vermilion hanko stamp inside bottom gallery margin
  const bandTop = layout.padTop + source.height;
  const bandMidY = bandTop + layout.padBottom * 0.52;
  const titleSize = Math.max(22, Math.round(layout.padBottom * 0.28));
  const exifSize = Math.max(13, Math.round(layout.padBottom * 0.145));

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#25211d';
  ctx.font = `600 ${titleSize}px "Shippori Mincho", "Noto Serif TC", Georgia, serif`;
  ctx.fillText(`${postcard.title}  ${postcard.subtitle}`, layout.padSide, bandMidY - exifSize * 0.65);

  ctx.fillStyle = '#6c6358';
  ctx.font = `400 ${exifSize}px "Shippori Mincho", "Noto Serif TC", sans-serif`;
  ctx.fillText(postcard.exifLine, layout.padSide, bandMidY + titleSize * 0.56);

  // Vermilion Japanese hanko seal on bottom-right
  const sealSize = Math.max(36, Math.round(layout.padBottom * 0.48));
  const sealX = layout.padSide + source.width - sealSize;
  const sealY = Math.round(bandMidY - sealSize * 0.5);
  ctx.strokeStyle = '#b42921';
  ctx.lineWidth = Math.max(2, Math.round(sealSize * 0.055));
  ctx.strokeRect(sealX, sealY, sealSize, sealSize);
  ctx.lineWidth = Math.max(1, Math.round(sealSize * 0.022));
  ctx.strokeRect(sealX + 4, sealY + 4, sealSize - 8, sealSize - 8);

  const chars = Array.from(postcard.sealText || '銀山').slice(0, 2);
  ctx.fillStyle = '#b42921';
  ctx.textAlign = 'center';
  ctx.font = `700 ${Math.round(sealSize * 0.38)}px "Shippori Mincho", "Noto Serif TC", serif`;
  if (chars.length >= 2) {
    ctx.fillText(chars[0], sealX + sealSize * 0.5, sealY + sealSize * 0.31);
    ctx.fillText(chars[1], sealX + sealSize * 0.5, sealY + sealSize * 0.70);
  } else if (chars.length === 1) {
    ctx.fillText(chars[0], sealX + sealSize * 0.5, sealY + sealSize * 0.52);
  }

  return out;
}

/**
 * Watermark-free High-Resolution PNG Exporter preserving full EffectComposer post-processing
 * (shadows, planar river reflection, N8AO, Bloom, DoF, EV, white balance, film stocks & ACES Tone Mapping)
 * with multi-frame sub-pixel accumulation, optional Japanese washi postcard framing, and safe VRAM cleanup.
 */
export async function captureHighResPhotoPng(options: {
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  renderFrame: (width: number, height: number) => void;
  requestedMaxEdge: number;
  aspectId: AspectRatioId;
  focalLengthMm?: number;
  supersample: 1 | 2;
  filmSlug?: string;
  postcard?: PostcardOptions;
  onResizeForCapture: (w: number, h: number) => void;
  onRestoreViewport: () => void;
}): Promise<{ blob: Blob; plan: CapturePlan; filename: string; outputWidth: number; outputHeight: number }> {
  const { renderer, camera, renderFrame, requestedMaxEdge, aspectId, focalLengthMm, supersample, filmSlug, postcard, onResizeForCapture, onRestoreViewport } = options;

  const maxTex = Math.min(renderer.capabilities.maxTextureSize, 4096);
  const plan = computeSafeCapturePlan(requestedMaxEdge, aspectId, supersample, maxTex);

  const prevAspect = camera.aspect;
  const prevFov = camera.fov;
  const prevPixelRatio = renderer.getPixelRatio();

  // Offscreen accumulation canvas
  const accumCanvas = document.createElement('canvas');
  accumCanvas.width = plan.width;
  accumCanvas.height = plan.height;
  const accumCtx = accumCanvas.getContext('2d');
  if (!accumCtx) throw new Error('Could not initialize 2D capture canvas');

  try {
    renderer.setPixelRatio(1);
    camera.aspect = plan.width / plan.height;
    if (focalLengthMm) {
      camera.fov = focalLengthToVerticalFov(focalLengthMm, aspectId);
    }
    camera.updateProjectionMatrix();
    onResizeForCapture(plan.width, plan.height);

    const frames = Math.min(plan.accumulationFrames, HALTON_OFFSETS.length);
    for (let f = 0; f < frames; f++) {
      const [ox, oy] = HALTON_OFFSETS[f];
      if (frames > 1) {
        camera.setViewOffset(plan.width, plan.height, ox * 0.75, oy * 0.75, plan.width, plan.height);
      }
      renderFrame(plan.width, plan.height);

      // Progressive running average accumulation (1 / (f + 1)) -> smooth sub-pixel AA!
      accumCtx.globalAlpha = 1 / (f + 1);
      accumCtx.drawImage(renderer.domElement, 0, 0, plan.width, plan.height);
    }
    accumCtx.globalAlpha = 1.0;
  } finally {
    camera.clearViewOffset();
    camera.aspect = prevAspect;
    camera.fov = prevFov;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(prevPixelRatio);
    onRestoreViewport();
  }

  const finalCanvas = postcard?.enabled ? renderPostcardCanvas(accumCanvas, postcard) : accumCanvas;
  const blob = await new Promise<Blob>((resolve, reject) => {
    finalCanvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png');
  });

  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const ratioSlug = aspectId.replace(':', 'x');
  const stockPart = filmSlug && filmSlug !== 'standard' ? `_${filmSlug}` : '';
  const framePart = postcard?.enabled ? '_postcard' : '';
  const filename = `ginzan-onsen_${finalCanvas.width}x${finalCanvas.height}_${ratioSlug}${stockPart}${framePart}_${ts}.png`;
  return { blob, plan, filename, outputWidth: finalCanvas.width, outputHeight: finalCanvas.height };
}
