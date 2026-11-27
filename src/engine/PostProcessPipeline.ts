import * as THREE from 'three';
import {
  BlendFunction,
  BloomEffect,
  DepthOfFieldEffect,
  Effect,
  EffectComposer,
  EffectPass,
  KernelSize,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { type QualityPresetConfig } from '../config/qualityPresets';
import { type LightingPresetConfig } from '../config/lightingPresets';

export type FilmProfileId = 'standard' | 'cinestill800t' | 'portra400' | 'classicChrome' | 'ilfordHp5';

const FILM_PROFILE_INDEX: Record<FilmProfileId, number> = {
  standard: 0,
  cinestill800t: 1,
  portra400: 2,
  classicChrome: 3,
  ilfordHp5: 4,
};

/**
 * Custom Linear HDR Cinematic Color Grading & Film Emulation Effect (runs strictly BEFORE single ACES Filmic ToneMapping):
 * - Physical EV Exposure compensation
 * - White Balance Kelvin temperature (2800K-9000K) + Green/Magenta Tint
 * - Subtle Blue Hour split shadow/highlight grading (preserves dark timber detail, avoids garish teal-orange)
 * - 5 Winter Night Film Stocks (Standard, CineStill 800T w/ warm halation, Kodak Portra 400, Classic Chrome, Ilford HP5 B&W)
 * - Controllable photographic silver-halide film grain
 */
class CinematicColorGradeEffect extends Effect {
  constructor() {
    super(
      'CinematicColorGradeEffect',
      /* glsl */ `
      uniform float uExposureEV;
      uniform float uKelvinShift;
      uniform float uTintShift;
      uniform vec3 uShadowTint;
      uniform vec3 uHighlightTint;
      uniform float uSaturation;
      uniform float uContrast;
      uniform float uFilmMode;
      uniform float uFilmGrain;
      uniform float uGrainSeed;

      float grainHash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 col = inputColor.rgb * exp2(uExposureEV);

        // White balance shift (Kelvin warm/cool + green/magenta tint)
        vec3 wb = vec3(
          1.0 + uKelvinShift * 0.28 + uTintShift * 0.08,
          1.0 - abs(uKelvinShift) * 0.03 - uTintShift * 0.14,
          1.0 - uKelvinShift * 0.28 + uTintShift * 0.08
        );
        col *= max(wb, vec3(0.4));

        // Gentle split shadow/highlight grading in linear space
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        float hiWeight = smoothstep(0.18, 1.35, lum);
        vec3 grade = mix(uShadowTint, uHighlightTint, hiWeight);
        col *= grade;

        // Subtle mid-tone contrast & saturation
        float newLum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(newLum), col, uSaturation);
        col = max(vec3(0.0), (col - 0.18) * uContrast + 0.18);

        // Optional Photo Mode Film Emulation Stocks (zero extra passes, strictly linear before ACES)
        if (uFilmMode > 0.5 && uFilmMode < 1.5) {
          // 1. CineStill 800T: cool tungsten-balanced shadows + signature warm red-orange remjet-free halation
          float fLum = dot(col, vec3(0.2126, 0.7152, 0.0722));
          vec3 shCool = vec3(0.90, 1.00, 1.11);
          vec3 hiWarm = vec3(1.06, 0.99, 0.92);
          col *= mix(shCool, hiWarm, smoothstep(0.14, 1.15, fLum));
          float halation = smoothstep(0.82, 2.35, max(col.r, fLum));
          col += vec3(0.46, 0.085, 0.025) * halation * 0.44;
          col = max(vec3(0.0), (col - 0.16) * 1.06 + 0.16);
        } else if (uFilmMode >= 1.5 && uFilmMode < 2.5) {
          // 2. Kodak Portra 400: warm creamy highlights, lifted soft shadows, gentle pastel saturation
          float fLum = dot(col, vec3(0.2126, 0.7152, 0.0722));
          col = col * mix(vec3(0.98, 0.98, 1.02), vec3(1.08, 1.02, 0.94), smoothstep(0.12, 1.1, fLum)) + vec3(0.007, 0.006, 0.005);
          float pLum = dot(col, vec3(0.2126, 0.7152, 0.0722));
          col = mix(vec3(pLum), col, 0.94);
          col = max(vec3(0.0), (col - 0.18) * 0.94 + 0.18);
        } else if (uFilmMode >= 2.5 && uFilmMode < 3.5) {
          // 3. Classic Chrome: restrained documentary saturation, deep steel-indigo shadows, crisp tonal punch
          float fLum = dot(col, vec3(0.2126, 0.7152, 0.0722));
          col *= mix(vec3(0.88, 0.95, 1.06), vec3(1.02, 0.98, 0.92), smoothstep(0.20, 1.25, fLum));
          float cLum = dot(col, vec3(0.2126, 0.7152, 0.0722));
          col = mix(vec3(cLum), col, 0.76);
          col = max(vec3(0.0), (col - 0.16) * 1.13 + 0.16);
        } else if (uFilmMode >= 3.5) {
          // 4. Ilford HP5 Plus 400: warm-weighted monochrome so amber lamps & shoji glow against dark winter snow
          float bw = dot(col, vec3(0.36, 0.52, 0.12));
          bw = max(0.0, (bw - 0.16) * 1.18 + 0.16);
          col = vec3(bw) * vec3(0.985, 0.992, 1.012);
        }

        // Controllable silver-halide film grain (weighted gently toward midtones/shadows, never washes blacks)
        if (uFilmGrain > 0.001) {
          float gLum = dot(col, vec3(0.2126, 0.7152, 0.0722));
          float g1 = grainHash(gl_FragCoord.xy + vec2(uGrainSeed * 13.7, uGrainSeed * 7.3));
          float g2 = grainHash(gl_FragCoord.xy * 0.5 + vec2(-uGrainSeed * 9.1, uGrainSeed * 19.3));
          float grain = ((g1 + g2) * 0.5 - 0.5) * 2.0;
          float envelope = smoothstep(0.004, 0.09, gLum) * (1.0 - smoothstep(0.65, 2.2, gLum) * 0.55);
          col = max(vec3(0.0), col + grain * uFilmGrain * 0.048 * (0.28 + envelope * 0.92));
        }

        outputColor = vec4(col, inputColor.a);
      }
      `,
      {
        blendFunction: BlendFunction.NORMAL,
        uniforms: new Map<string, THREE.Uniform<unknown>>([
          ['uExposureEV', new THREE.Uniform(0.05)],
          ['uKelvinShift', new THREE.Uniform(0.0)],
          ['uTintShift', new THREE.Uniform(0.0)],
          ['uShadowTint', new THREE.Uniform(new THREE.Vector3(0.92, 0.97, 1.08))],
          ['uHighlightTint', new THREE.Uniform(new THREE.Vector3(1.05, 1.0, 0.94))],
          ['uSaturation', new THREE.Uniform(1.04)],
          ['uContrast', new THREE.Uniform(1.05)],
          ['uFilmMode', new THREE.Uniform(0.0)],
          ['uFilmGrain', new THREE.Uniform(0.0)],
          ['uGrainSeed', new THREE.Uniform(1.0)],
        ]),
      }
    );
  }
}

export interface PhotoOpticalParams {
  dofEnabled: boolean;
  focusDistance: number;
  apertureFStop: number; // f/1.4 .. f/16
  focalLengthMm: number;
  exposureEVOffset: number;
  whiteBalanceKelvin: number; // 2800..9000 (neutral 5600)
  whiteBalanceTint: number; // -1..+1
  filmProfile: FilmProfileId;
  filmGrain: number; // 0..1
}

/**
 * Single-ToneMapping Post-Processing Pipeline:
 * Renderer MUST stay THREE.NoToneMapping; ACES Filmic is applied ONCE at the end of EffectComposer.
 */
export class PostProcessPipeline {
  public readonly composer: EffectComposer;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;

  private renderPass: RenderPass;
  private n8aoPass: N8AOPostPass | null = null;
  private effectPass: EffectPass | null = null;

  private readonly bloomEffect: BloomEffect;
  private readonly dofEffect: DepthOfFieldEffect;
  private readonly colorGradeEffect: CinematicColorGradeEffect;
  private readonly toneMappingEffect: ToneMappingEffect;
  private readonly vignetteEffect: VignetteEffect;
  private readonly smaaEffect: SMAAEffect;

  private baseExposureEV = 0.05;
  private currentPreset: QualityPresetConfig;
  private dofActiveInPass = false;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    initialQuality: QualityPresetConfig
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.currentPreset = initialQuality;

    // Enforce single tone mapping inside postprocessing only
    renderer.toneMapping = THREE.NoToneMapping;

    this.composer = new EffectComposer(renderer, {
      frameBufferType: THREE.HalfFloatType,
      multisampling: initialQuality.multisampling,
    });

    this.renderPass = new RenderPass(scene, camera);

    this.bloomEffect = new BloomEffect({
      mipmapBlur: true,
      luminanceThreshold: 1.12,
      luminanceSmoothing: 0.25,
      intensity: 0.48,
      radius: 0.68,
    });

    this.dofEffect = new DepthOfFieldEffect(camera, {
      worldFocusDistance: 10.0,
      worldFocusRange: 6.0,
      bokehScale: 0.0, // Disabled in Exploration mode by default
      resolutionScale: 0.5,
    });

    this.colorGradeEffect = new CinematicColorGradeEffect();
    this.toneMappingEffect = new ToneMappingEffect({
      mode: ToneMappingMode.ACES_FILMIC,
    });
    this.vignetteEffect = new VignetteEffect({
      eskil: false,
      offset: 0.34,
      darkness: 0.38,
    });
    this.smaaEffect = new SMAAEffect({ preset: SMAAPreset.HIGH });

    this.rebuildPasses(initialQuality);
  }

  public rebuildPasses(quality: QualityPresetConfig): void {
    this.currentPreset = quality;
    this.composer.removeAllPasses();
    this.composer.multisampling = quality.multisampling;

    if (this.effectPass) {
      // Clear pass shader/material cleanly without destroying our shared persistent Effects!
      (this.effectPass as unknown as { effects: Effect[] }).effects = [];
      this.effectPass.dispose();
      this.effectPass = null;
    }

    this.composer.addPass(this.renderPass);

    if (quality.aoEnabled) {
      if (!this.n8aoPass) {
        const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
        const ao = new N8AOPostPass(this.scene, this.camera, size.x, size.y);
        ao.configuration.aoRadius = 1.45;
        ao.configuration.distanceFalloff = 0.85;
        ao.configuration.intensity = 1.18;
        ao.configuration.color = new THREE.Color('#13233e');
        this.n8aoPass = ao;
      }
      this.n8aoPass.configuration.halfRes = quality.aoHalfRes;
      this.n8aoPass.configuration.aoSamples = quality.aoSamples;
      this.n8aoPass.configuration.denoiseSamples = quality.id === 'cinema' ? 8 : 4;
      this.composer.addPass(this.n8aoPass);
    }

    const effects: Effect[] = [this.bloomEffect];
    if (this.dofActiveInPass) {
      effects.push(this.dofEffect);
    }
    effects.push(this.colorGradeEffect, this.toneMappingEffect, this.vignetteEffect);
    if (quality.useSmaa) {
      effects.push(this.smaaEffect);
    }

    this.effectPass = new EffectPass(this.camera, ...effects);
    this.composer.addPass(this.effectPass);
  }

  public applyLightingPreset(preset: LightingPresetConfig): void {
    this.baseExposureEV = preset.exposureEV;
    this.bloomEffect.luminanceMaterial.threshold = preset.bloomThreshold;
    this.bloomEffect.intensity = preset.bloomIntensity;
    this.bloomEffect.mipmapBlurPass.radius = 0.68;

    const u = this.colorGradeEffect.uniforms;
    (u.get('uExposureEV') as THREE.Uniform<number>).value = preset.exposureEV;
    (u.get('uShadowTint') as THREE.Uniform<THREE.Vector3>).value.set(...preset.shadowTint);
    (u.get('uHighlightTint') as THREE.Uniform<THREE.Vector3>).value.set(...preset.highlightTint);
    (u.get('uSaturation') as THREE.Uniform<number>).value = preset.saturation;
    (u.get('uContrast') as THREE.Uniform<number>).value = preset.contrast;
  }

  public setPhotoOpticalParams(params: PhotoOpticalParams): void {
    const u = this.colorGradeEffect.uniforms;
    (u.get('uExposureEV') as THREE.Uniform<number>).value = this.baseExposureEV + params.exposureEVOffset;
    // Map Kelvin 2800..9000 relative to 5600K neutral -> -1..+1 (warmer Kelvin slider adds warmth)
    const kelvinShift = THREE.MathUtils.clamp((params.whiteBalanceKelvin - 5600) / 3000, -1.0, 1.0);
    (u.get('uKelvinShift') as THREE.Uniform<number>).value = kelvinShift;
    (u.get('uTintShift') as THREE.Uniform<number>).value = THREE.MathUtils.clamp(params.whiteBalanceTint, -1.0, 1.0);
    (u.get('uFilmMode') as THREE.Uniform<number>).value = FILM_PROFILE_INDEX[params.filmProfile] ?? 0;
    (u.get('uFilmGrain') as THREE.Uniform<number>).value = THREE.MathUtils.clamp(params.filmGrain, 0.0, 1.0);

    const wantDof = Boolean(params.dofEnabled);
    if (wantDof !== this.dofActiveInPass) {
      this.dofActiveInPass = wantDof;
      this.rebuildPasses(this.currentPreset);
    }

    if (wantDof) {
      // Physical approximation: wider aperture (smaller f-stop) & longer focal length -> stronger bokeh & tighter focus range
      const fNorm = THREE.MathUtils.clamp((16.0 - params.apertureFStop) / (16.0 - 1.4), 0.0, 1.0);
      const focalFactor = THREE.MathUtils.clamp(params.focalLengthMm / 50.0, 0.45, 2.2);
      const bokeh = THREE.MathUtils.clamp(Math.pow(fNorm, 1.6) * 5.2 * focalFactor, 0.0, 7.5);
      const range = THREE.MathUtils.clamp((params.apertureFStop * 0.85) / focalFactor, 1.4, 24.0);
      this.dofEffect.bokehScale = bokeh;
      this.dofEffect.cocMaterial.worldFocusDistance = Math.max(0.8, params.focusDistance);
      this.dofEffect.cocMaterial.worldFocusRange = range;
      this.dofEffect.blurPass.kernelSize = this.currentPreset.id === 'cinema' ? KernelSize.LARGE : KernelSize.MEDIUM;
    } else {
      this.dofEffect.bokehScale = 0.0;
    }
  }

  public setGrainSeed(seed: number): void {
    const u = this.colorGradeEffect.uniforms.get('uGrainSeed') as THREE.Uniform<number> | undefined;
    if (u) u.value = 1.0 + (seed % 1000.0);
  }

  public setSize(width: number, height: number): void {
    this.composer.setSize(width, height, false);
  }

  public render(deltaTime?: number): void {
    this.composer.render(deltaTime);
  }

  public dispose(): void {
    if (this.n8aoPass) this.n8aoPass.dispose();
    if (this.effectPass) this.effectPass.dispose();
    this.composer.dispose();
  }
}
