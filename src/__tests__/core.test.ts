import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import manifestData from '../../public/data/scene_manifest.json';
import {
  ASPECT_RATIO_VALUES,
  computePostcardLayout,
  computePreviewVerticalFov,
  computeSafeCapturePlan,
  focalLengthToVerticalFov,
  type AspectRatioId,
} from '../photo/CaptureExporter';
import {
  computeResponsiveExploreFov,
  DEFAULT_QUALITY_TIER,
  detectInitialQualityTier,
  detectIsTouchDevice,
  isPhotoModeSupported,
  QUALITY_PRESETS,
} from '../config/qualityPresets';
import { LIGHTING_PRESETS, DEFAULT_LIGHTING_PRESET } from '../config/lightingPresets';
import { EnvironmentSystem } from '../engine/EnvironmentSystem';
import { LOCALE_BUNDLES } from '../config/i18n';
import { CULTURAL_HOTSPOTS } from '../config/hotspots';
import { LightingRig } from '../engine/LightingRig';
import { type FilmProfileId } from '../engine/PostProcessPipeline';
import { BGM_TRACKS, SoundscapeEngine } from '../audio/SoundscapeEngine';
import { CollisionWorld } from '../controls/CollisionWorld';
import { DEFAULT_EXPLORATION_SETTINGS } from '../controls/ExplorationController';
import { createSharedMaterialUniforms, MAX_SHADER_LAMPS } from '../shaders/MaterialEnhancers';
import { type SceneManifestLight } from '../engine/AssetLoader';

describe('Photo Mode Optical & Sensor Crop Math', () => {
  it('computes accurate 35mm full-frame vertical FOV across 14-135mm focal lengths', () => {
    // On 3:2 native full-frame sensor (24mm height), 50mm lens -> 2 * atan(24 / 100) ≈ 26.99°
    const fov50 = focalLengthToVerticalFov(50, '3:2');
    expect(fov50).toBeCloseTo(26.99, 1);

    const fov14 = focalLengthToVerticalFov(14, '16:9');
    const fov135 = focalLengthToVerticalFov(135, '16:9');
    expect(fov14).toBeGreaterThan(fov50);
    expect(fov135).toBeLessThan(12);
  });

  it('supports all 6 aspect ratios including 21:9, 9:16, and 1:1 with exact output ratios', () => {
    const ratios: AspectRatioId[] = ['16:9', '4:3', '3:2', '21:9', '9:16', '1:1'];
    for (const r of ratios) {
      const plan = computeSafeCapturePlan(3840, r, 1, 8192, 1600);
      expect(plan.width / plan.height).toBeCloseTo(ASPECT_RATIO_VALUES[r], 1);
      expect(plan.accumulationFrames).toBeGreaterThanOrEqual(2);
    }
  });

  it('aligns letterboxed 21:9 preview FOV with exact export framing while keeping pillarboxed 1:1/9:16 exact', () => {
    const vp16x9 = 16 / 9;
    const export21x9 = focalLengthToVerticalFov(35, '21:9');
    const preview21x9 = computePreviewVerticalFov(35, '21:9', vp16x9);
    // Letterboxed preview must widen vertical FOV so the centered 21:9 crop box matches export21x9
    expect(preview21x9).toBeGreaterThan(export21x9);
    // Pillarboxed 1:1 & 9:16 keep exact identical vertical FOV
    expect(computePreviewVerticalFov(35, '1:1', vp16x9)).toBeCloseTo(focalLengthToVerticalFov(35, '1:1'), 4);
    expect(computePreviewVerticalFov(35, '9:16', vp16x9)).toBeCloseTo(focalLengthToVerticalFov(35, '9:16'), 4);
  });

  it('prevents unsafe 4K × 2x (7680px) VRAM spikes on 8GB GPUs via safe resolution cap & AA', () => {
    const plan = computeSafeCapturePlan(3840, '16:9', 2, 8192, 1400);
    expect(plan.downscaledForVram).toBe(true);
    expect(plan.width).toBeLessThanOrEqual(4096);
    expect(plan.estimatedVramMB).toBeLessThanOrEqual(1400);
    expect(plan.accumulationFrames).toBeGreaterThanOrEqual(4);
  });
});

describe('Quality & Lighting Presets Integrity', () => {
  it('defines Cinema, Ultra (default), High, Medium with RTX 2060S-safe Ultra defaults', () => {
    expect(DEFAULT_QUALITY_TIER).toBe('ultra');
    expect(Object.keys(QUALITY_PRESETS)).toEqual(['cinema', 'ultra', 'high', 'medium']);
    expect(QUALITY_PRESETS.ultra.maxDpr).toBeLessThanOrEqual(1.5);
    expect(QUALITY_PRESETS.ultra.aoHalfRes).toBe(true);
    expect(QUALITY_PRESETS.cinema.aoHalfRes).toBe(false);
  });

  it('defines 4 independently tuned lighting presets with distinct physical parameters', () => {
    expect(DEFAULT_LIGHTING_PRESET).toBe('blueHour');
    expect(Object.keys(LIGHTING_PRESETS)).toEqual(['blueHour', 'midnight', 'heavySnow', 'clearWinter']);
    expect(LIGHTING_PRESETS.midnight.moonIntensity).toBeLessThan(LIGHTING_PRESETS.blueHour.moonIntensity);
    expect(LIGHTING_PRESETS.heavySnow.fogDensity).toBeGreaterThan(LIGHTING_PRESETS.clearWinter.fogDensity);
    expect(LIGHTING_PRESETS.heavySnow.snowfallDefault).toBeGreaterThan(LIGHTING_PRESETS.clearWinter.snowfallDefault);

    // Phase 7 sky & north-east physical moon alignment checks
    expect(LIGHTING_PRESETS.heavySnow.starVisibility).toBe(0);
    expect(LIGHTING_PRESETS.clearWinter.starVisibility).toBeGreaterThan(LIGHTING_PRESETS.blueHour.starVisibility);
    expect(LIGHTING_PRESETS.clearWinter.moonDiskVisibility).toBeGreaterThan(LIGHTING_PRESETS.heavySnow.moonDiskVisibility);
    const scene = new THREE.Scene();
    const env = new EnvironmentSystem(scene);
    for (const preset of Object.values(LIGHTING_PRESETS)) {
      expect(preset.moonPosition[2]).toBeLessThan(0);
      expect(preset.townGlowStrength).toBeGreaterThan(0);
      env.applyPreset(preset, 1.0);
    }
    env.dispose();
  });
});

describe('Blender Scene Manifest & Asset Integrity', () => {
  it('validates exported scene_manifest.json structure and 8 curated camera viewpoints', () => {
    expect(manifestData.version).toBeTruthy();
    expect(manifestData.models.length).toBeGreaterThanOrEqual(5);
    expect(manifestData.viewpoints.length).toBeGreaterThanOrEqual(8);
    expect(manifestData.tourNodes.length).toBeGreaterThanOrEqual(7);
    expect(manifestData.collisionProxyUrl).toContain('collision_proxy');
    // Ensure no obsolete Phase 1 VS GLB paths remain referenced
    const allUrls = [
      manifestData.collisionProxyUrl,
      ...manifestData.models.map((m) => m.url),
      ...manifestData.instancedProps.map((p) => p.url),
    ];
    expect(allUrls.every((u) => !u.includes('_vs.glb'))).toBe(true);
  });

  it('keeps ja and zh-Hant i18n bundles in full parity with viewpoints, hotspots, and quality tiers', () => {
    const ja = LOCALE_BUNDLES.ja;
    const zh = LOCALE_BUNDLES['zh-Hant'];
    expect(Object.keys(ja.textById).sort()).toEqual(Object.keys(zh.textById).sort());
    for (const vp of manifestData.viewpoints) {
      expect(ja.viewpoints[vp.id]).toBeTruthy();
      expect(zh.viewpoints[vp.id]).toBeTruthy();
    }
    for (const hs of CULTURAL_HOTSPOTS) {
      expect(ja.hotspots[hs.id]?.title).toBeTruthy();
      expect(zh.hotspots[hs.id]?.title).toBeTruthy();
    }
    for (const tier of Object.keys(QUALITY_PRESETS) as Array<keyof typeof QUALITY_PRESETS>) {
      expect(ja.qualityDescriptions[tier]).toBeTruthy();
      expect(zh.qualityDescriptions[tier]).toBeTruthy();
    }
  });

  it('preserves cool waterfall accent color and dynamically tracks nearest 16 shader lamps along 110m street', () => {
    const scene = new THREE.Scene();
    const shared = createSharedMaterialUniforms();
    const rig = new LightingRig(scene, shared);
    rig.initFromManifest(scene, manifestData.lights as SceneManifestLight[]);
    rig.applyPreset(LIGHTING_PRESETS.blueHour, scene);
    rig.setLanternWarmthScale(1.4);

    // Cool waterfall accent light must stay cool-blue (b > r), never overwritten to warm amber
    const wfLight = scene.children.find(
      (c): c is THREE.PointLight => c instanceof THREE.PointLight && Math.abs(c.position.z - -63.5) < 0.1
    );
    expect(wfLight).toBeDefined();
    expect(wfLight!.color.b).toBeGreaterThan(wfLight!.color.r);

    // Moving camera to north waterfall plaza must shift nearest shader lamps to north stretch (z < 0)
    rig.update(1.0, new THREE.Vector3(0, 2, -52));
    expect(rig.getLampCount()).toBe(MAX_SHADER_LAMPS);
    const avgNorthZ =
      rig.getLampPositions().slice(0, rig.getLampCount()).reduce((s, p) => s + p.z, 0) / rig.getLampCount();
    expect(avgNorthZ).toBeLessThan(-10);

    // Moving camera back to south entrance must shift nearest shader lamps back south (z > 0)
    rig.update(2.0, new THREE.Vector3(0, 2, 36));
    const avgSouthZ =
      rig.getLampPositions().slice(0, rig.getLampCount()).reduce((s, p) => s + p.z, 0) / rig.getLampCount();
    expect(avgSouthZ).toBeGreaterThan(5);
    rig.dispose();
  });

  it('validates 5 film stocks i18n parity, postcard layout geometry, and audio asset/mute safety', async () => {
    const films: FilmProfileId[] = ['standard', 'cinestill800t', 'portra400', 'classicChrome', 'ilfordHp5'];
    for (const f of films) {
      expect(LOCALE_BUNDLES.ja.filmProfiles[f]).toBeTruthy();
      expect(LOCALE_BUNDLES['zh-Hant'].filmProfiles[f]).toBeTruthy();
    }
    expect(LOCALE_BUNDLES.ja.postcardSeal).toBeTruthy();
    expect(LOCALE_BUNDLES['zh-Hant'].postcardSeal).toBeTruthy();

    // Postcard border must preserve inner image and give a wider gallery margin at the bottom
    const land = computePostcardLayout(3840, 2160);
    expect(land.canvasWidth).toBeGreaterThan(3840);
    expect(land.canvasHeight).toBeGreaterThan(2160);
    expect(land.padBottom).toBeGreaterThan(land.padTop * 2);

    const port = computePostcardLayout(1440, 2560);
    expect(port.canvasWidth).toBeGreaterThan(1440);
    expect(port.padBottom).toBeGreaterThan(port.padTop * 2);

    // Muted SoundscapeEngine must lazily keep mute state across track switches & safely no-op shutter SFX
    expect(BGM_TRACKS.map((t) => t.id)).toEqual(['hanadoki', 'snowyDay4']);
    expect(LOCALE_BUNDLES.ja.audioOn).toBe('音楽 入');
    expect(LOCALE_BUNDLES['zh-Hant'].audioOn).toBe('音樂 開');

    const engine = new SoundscapeEngine();
    expect(engine.isMuted()).toBe(true);
    expect(engine.getTrack()).toBe('hanadoki');
    await engine.selectTrack('snowyDay4');
    expect(engine.getTrack()).toBe('snowyDay4');
    expect(engine.isMuted()).toBe(true);
    expect(() => engine.triggerShutterSound()).not.toThrow();
    engine.dispose();
  });

  it('detects river-void/aerial perches as non-walkable and projects them onto the nearest cobblestone walkway', () => {
    const root = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial();
    // Dual walkable stone walkways matching 110m Ginzan corridor: West X in [-6.8, -2.8], East X in [2.8, 6.8]
    const west = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.5, 100.0), mat);
    west.position.set(-4.8, -0.25, 0);
    const east = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.5, 100.0), mat);
    east.position.set(4.8, -0.25, 0);
    root.add(west, east);

    const world = new CollisionWorld(root);
    const fallback = new THREE.Vector3(-4.5, 0, 14.5);

    // Main-bridge scenic perch (over river at X=2.35) & elevated aerial perch (Y=14.85) must be non-walkable
    expect(world.isWalkableAt(new THREE.Vector3(2.35, 0.8, 20.6))).toBe(false);
    expect(world.isWalkableAt(new THREE.Vector3(5.2, 14.85, 39.5))).toBe(false);
    expect(world.isWalkableAt(new THREE.Vector3(-4.2, 0.0, 31.0))).toBe(true);

    // Projecting main-bridge perch must land safely onto the east cobblestone walkway (X >= 3.5, Y ≈ 0)
    const landedMain = world.findNearestWalkablePos(new THREE.Vector3(2.35, 2.45, 20.6), fallback);
    expect(landedMain.x).toBeGreaterThanOrEqual(3.5);
    expect(Math.abs(landedMain.y)).toBeLessThan(0.1);
    expect(world.isWalkableAt(landedMain)).toBe(true);

    // Projecting elevated aerial viewpoint must land cleanly on ground right below
    const landedAerial = world.findNearestWalkablePos(new THREE.Vector3(5.2, 16.5, 39.5), fallback);
    expect(Math.abs(landedAerial.y)).toBeLessThan(0.1);
    expect(world.isWalkableAt(landedAerial)).toBe(true);

    // Projecting inside Warashi-yu footprint must sidestep to open west aisle (X >= -4.4)
    const landedWarashi = world.findNearestWalkablePos(new THREE.Vector3(-5.8, 1.6, 10.2), fallback);
    expect(landedWarashi.x).toBeGreaterThanOrEqual(-4.45);
    expect(world.isWalkableAt(landedWarashi)).toBe(true);

    world.dispose();
  });

  it('auto-detects touch/mobile quality tier, preserves desktop Ultra, and widens portrait FOV cleanly', () => {
    expect(detectIsTouchDevice({ coarsePointer: false, maxTouchPoints: 0, viewportWidth: 1440 })).toBe(false);
    expect(detectIsTouchDevice({ coarsePointer: true, maxTouchPoints: 5, viewportWidth: 390 })).toBe(true);
    expect(detectIsTouchDevice({ coarsePointer: false, maxTouchPoints: 5, viewportWidth: 820 })).toBe(true);

    expect(detectInitialQualityTier({ isTouch: false, viewportWidth: 1440, deviceMemoryGB: 8 })).toBe('ultra');
    expect(detectInitialQualityTier({ isTouch: true, viewportWidth: 390, deviceMemoryGB: 6 })).toBe('medium');
    expect(detectInitialQualityTier({ isTouch: false, viewportWidth: 600 })).toBe('medium');
    expect(detectInitialQualityTier({ isTouch: false, viewportWidth: 1280, deviceMemoryGB: 4 })).toBe('medium');

    expect(computeResponsiveExploreFov(52, 16 / 9)).toBe(52);
    const portraitFov = computeResponsiveExploreFov(52, 390 / 844);
    expect(portraitFov).toBeGreaterThan(68);
    expect(portraitFov).toBeLessThanOrEqual(76);

    expect(LOCALE_BUNDLES.ja.touchHint).toBeTruthy();
    expect(LOCALE_BUNDLES['zh-Hant'].touchHint).toBeTruthy();

    expect(isPhotoModeSupported({ coarsePointer: false, maxTouchPoints: 0, viewportWidth: 1440 })).toBe(true);
    expect(isPhotoModeSupported({ coarsePointer: true, maxTouchPoints: 5, viewportWidth: 390 })).toBe(false);
    expect(isPhotoModeSupported({ coarsePointer: true, maxTouchPoints: 5, viewportWidth: 844 })).toBe(false);
    expect(isPhotoModeSupported({ coarsePointer: false, maxTouchPoints: 0, viewportWidth: 768 })).toBe(false);
    expect(DEFAULT_EXPLORATION_SETTINGS.moveSpeedMultiplier).toBe(1.8);
  });
});
