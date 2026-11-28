import * as THREE from 'three';
import {
  computeResponsiveExploreFov,
  detectInitialQualityTier,
  detectIsTouchDevice,
  isPhotoModeSupported,
  QUALITY_PRESETS,
  type QualityTier,
} from './config/qualityPresets';
import {
  DEFAULT_LIGHTING_PRESET,
  LIGHTING_PRESETS,
  type LightingPresetId,
} from './config/lightingPresets';
import { getInitialLocale, LOCALE_BUNDLES } from './config/i18n';
import { AssetLoader, type SceneManifest, type SceneManifestViewpoint } from './engine/AssetLoader';
import { EnvironmentSystem } from './engine/EnvironmentSystem';
import { LightingRig } from './engine/LightingRig';
import { PostProcessPipeline } from './engine/PostProcessPipeline';
import { SceneAssembler } from './engine/SceneAssembler';
import { createSharedMaterialUniforms } from './shaders/MaterialEnhancers';
import { RiverWaterSystem } from './shaders/RiverWaterShader';
import { ShiroganeWaterfallSystem } from './shaders/ShiroganeWaterfallShader';
import { FallingSnowSystem } from './shaders/FallingSnowShader';
import { MistSteamSystem } from './shaders/MistSteamShader';
import { CollisionWorld } from './controls/CollisionWorld';
import { ExplorationController } from './controls/ExplorationController';
import { CinematicTourController } from './controls/CinematicTourController';
import { PhotoModeController, type PhotoModeState } from './photo/PhotoModeController';
import { captureHighResPhotoPng } from './photo/CaptureExporter';
import { type BgmTrackId, SoundscapeEngine } from './audio/SoundscapeEngine';
import { UIController } from './ui/UIController';

type ExperienceMode = 'explore' | 'tour' | 'photo';

interface TelemetrySnapshot {
  ready: boolean;
  fps: number;
  frameTimeMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  qualityTier: QualityTier;
  lightingPreset: LightingPresetId;
  mode: ExperienceMode;
  viewpoints: string[];
  loadTimeMs: number;
}

declare global {
  interface Window {
    __GINZAN_APP__?: {
      getStats: () => TelemetrySnapshot;
      setLightingPreset: (id: LightingPresetId) => void;
      setQualityTier: (tier: QualityTier) => void;
      snapViewpoint: (id: string) => boolean;
      setMode: (mode: ExperienceMode) => void;
      setPhotoState: (patch: Partial<PhotoModeState>) => void;
      setUiHidden: (hidden: boolean, qaClean?: boolean) => void;
      setAtmosphere: (patch: Partial<{ snow: number; fog: number; lantern: number; steam: number }>) => void;
      setCameraRaw: (pos: [number, number, number], target: [number, number, number], fov?: number) => void;
      stepWalkTest: (steps: number, forwardDir?: [number, number], startPos?: [number, number, number]) => { start: number[]; end: number[]; maxY: number; bridgesCrossed: number };
      captureCanvasDataUrl: () => string;
      benchmarkRenderMs: (frames?: number) => { avgMs: number; estFps: number; drawCalls: number; triangles: number; textures: number };
      testCapture4K: (postcard?: boolean) => Promise<{ width: number; height: number; outputWidth: number; outputHeight: number; bytes: number; downscaled: boolean; filename: string }>;
      getCameraFov: () => number;
      getFeetPos: () => [number, number, number];
      setTouchOverride: (isTouch: boolean) => void;
      setVirtualMove: (forward: number, right: number) => void;
      getWalkSpeed: () => number;
      getAudioState: () => { muted: boolean; track: BgmTrackId; volume: number };
      selectBgmTrack: (id: BgmTrackId) => Promise<void>;
    };
  }
}

async function bootstrap(): Promise<void> {
  const tStart = performance.now();
  const canvas = document.getElementById('scene-canvas') as HTMLCanvasElement;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false, // Handled cleanly by EffectComposer MSAA / SMAA
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false, // Avoids unnecessary D3D11/ANGLE swap-chain copy every frame
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping; // Single ACES Filmic inside PostProcessPipeline!
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // Static moonlight shadows baked on demand (saves ~50 DC & 150k tris/frame!)
  renderer.info.autoReset = false; // Manually reset once per frame to measure true total Draw Calls & Triangles!

  const scene = new THREE.Scene();
  let isTouchDevice = detectIsTouchDevice();
  let currentQuality: QualityTier = detectInitialQualityTier();
  let currentLighting: LightingPresetId = DEFAULT_LIGHTING_PRESET;
  let mode: ExperienceMode = 'explore';
  let simTime = 0;

  const initialExploreFov = computeResponsiveExploreFov(52, window.innerWidth / Math.max(1, window.innerHeight));
  const camera = new THREE.PerspectiveCamera(
    initialExploreFov,
    window.innerWidth / Math.max(1, window.innerHeight),
    0.12,
    220
  );

  const atmo = {
    snow: LIGHTING_PRESETS[currentLighting].snowfallDefault,
    fog: 1.0,
    lantern: 1.0,
    steam: LIGHTING_PRESETS[currentLighting].steamDefault,
  };

  const applyRendererViewport = () => {
    const q = QUALITY_PRESETS[currentQuality];
    const dpr = Math.min(window.devicePixelRatio || 1, q.maxDpr);
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  };
  applyRendererViewport();

  const sharedUniforms = createSharedMaterialUniforms();
  const loader = new AssetLoader(renderer);
  loader.setMaxAnisotropy(QUALITY_PRESETS[currentQuality].maxTextureAnisotropy);

  const envSystem = new EnvironmentSystem(scene);
  const lightingRig = new LightingRig(scene, sharedUniforms);
  const riverWater = new RiverWaterSystem(5.85, 124.0, -1.35, -9.0);
  scene.add(riverWater.mesh);

  const waterfall = new ShiroganeWaterfallSystem([0, 6.2, -67.8], 4.2, 15.8);
  scene.add(waterfall.mesh);

  const snowSystem = new FallingSnowSystem(QUALITY_PRESETS.cinema.snowParticleCount);
  scene.add(snowSystem.points);

  const postProcess = new PostProcessPipeline(renderer, scene, camera, QUALITY_PRESETS[currentQuality]);
  const soundscape = new SoundscapeEngine();

  // Temporary progress helper before UIController mounts manifest viewpoints
  const initLoc = LOCALE_BUNDLES[getInitialLocale()];
  const setInitialProgress = (p: number, msg: string) => {
    const prog = document.getElementById('load-progress') as HTMLProgressElement | null;
    const txt = document.getElementById('load-status');
    if (prog) prog.value = Math.round(p * 100);
    if (txt) txt.textContent = msg;
  };

  setInitialProgress(0.08, initLoc.loadingManifest);
  const manifest: SceneManifest = await loader.loadManifest('/data/scene_manifest.json');

  // Load Blue Hour HDRI environment map for authentic metallic/wet-stone/ice reflections
  setInitialProgress(0.18, initLoc.loadingHdri);
  try {
    const envTex = await loader.loadHdriEnv(renderer, '/assets/hdri/blue_hour_night.hdr');
    scene.environment = envTex;
  } catch (err) {
    console.warn('Optional HDRI skipped:', err);
  }

  const assembler = new SceneAssembler(loader, scene, lightingRig, sharedUniforms);
  const assembled = await assembler.assemble(manifest, (frac, msg) => {
    setInitialProgress(0.22 + frac * 0.72, msg);
  });

  snowSystem.setLampPositions(lightingRig.getLampPositions(), lightingRig.getLampCount());
  const steamSystem = new MistSteamSystem(manifest.steamEmitters, QUALITY_PRESETS.cinema.steamParticleCount);
  scene.add(steamSystem.points);

  const collisionWorld = new CollisionWorld(assembled.collisionRoot);
  const exploration = new ExplorationController(
    camera,
    canvas,
    collisionWorld,
    manifest.spawn.position,
    manifest.spawn.lookAt
  );
  const tour = new CinematicTourController(camera, manifest.tourNodes);
  const photoMode = new PhotoModeController(camera, canvas, scene);
  const canUsePhotoMode = () => isPhotoModeSupported({ isTouch: isTouchDevice, viewportWidth: window.innerWidth });

  let ui: UIController;
  let isCapturingPhoto = false;
  let isContextLost = false;
  let isReady = false;
  let smoothedFps = 60;
  let smoothedFrameMs = 16.6;

  // Graceful WebGL Context Lost / Restored recovery guard
  const contextBanner = document.getElementById('context-lost-banner');
  document.getElementById('btn-reload-page')?.addEventListener('click', () => window.location.reload());
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    isContextLost = true;
    if (contextBanner) contextBanner.hidden = false;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    isContextLost = false;
    if (contextBanner) contextBanner.hidden = true;
    applyQualityTier(currentQuality);
    applyLightingPreset(currentLighting, false);
    renderSingleFrame(0);
  });

  const requestShadowUpdate = () => {
    renderer.shadowMap.needsUpdate = true;
  };

  const applyLightingPreset = (id: LightingPresetId, resetSliders = true) => {
    currentLighting = id;
    const preset = LIGHTING_PRESETS[id];
    if (resetSliders) {
      atmo.snow = preset.snowfallDefault;
      atmo.fog = 1.0;
      atmo.lantern = 1.0;
      atmo.steam = preset.steamDefault;
      ui?.syncAtmosphereSliders(atmo);
    }

    envSystem.applyPreset(preset, atmo.fog);
    lightingRig.applyPreset(preset, scene);
    lightingRig.setLanternWarmthScale(atmo.lantern);
    postProcess.applyLightingPreset(preset);
    postProcess.setPhotoOpticalParams(photoMode.getOpticalParams());
    requestShadowUpdate();

    // Sync river water shader uniforms with active lighting preset
    riverWater.uniforms.uDeepColor.value.set(preset.waterDeepColor);
    riverWater.uniforms.uMoonColor.value.set(preset.moonColor);
    riverWater.uniforms.uMoonDir.value.set(...preset.moonPosition).normalize();
    riverWater.uniforms.uLanternColor.value.set(preset.lanternColor);
    riverWater.uniforms.uReflectionStrength.value = preset.waterReflectionStrength;
    riverWater.uniforms.uFogColor.value.set(preset.fogColor);
    riverWater.uniforms.uFogDensity.value = preset.fogDensity * atmo.fog;

    ui?.syncLightingButtons(id);
  };

  const applyQualityTier = (tier: QualityTier) => {
    currentQuality = tier;
    const q = QUALITY_PRESETS[tier];
    applyRendererViewport();
    loader.setMaxAnisotropy(q.maxTextureAnisotropy);
    assembler.materialLib.setAnisotropy(q.maxTextureAnisotropy);
    lightingRig.setShadowMapSize(q.shadowMapSize);
    lightingRig.setMaxPointLights(q.maxDynamicPointLights);
    snowSystem.setParticleBudget(q.snowParticleCount);
    steamSystem.setParticleBudget(q.steamParticleCount);
    riverWater.setReflectionScale(q.riverReflectionScale, window.innerWidth, window.innerHeight);
    riverWater.setReflectionUpdateStride(tier === 'medium' ? 2 : 1);
    postProcess.rebuildPasses(q);
    postProcess.setSize(window.innerWidth, window.innerHeight);
    postProcess.applyLightingPreset(LIGHTING_PRESETS[currentLighting]);
    postProcess.setPhotoOpticalParams(photoMode.getOpticalParams());
    requestShadowUpdate();
    ui?.syncQualityButtons(tier);
  };

  const switchMode = (nextMode: ExperienceMode) => {
    if (nextMode === 'photo' && !canUsePhotoMode()) return;
    if (nextMode === mode) return;
    const prev = mode;
    if (prev === 'photo') {
      photoMode.exit();
    }
    if (prev === 'tour') {
      tour.stopTour();
    }

    mode = nextMode;
    exploration.exitPointerLock();
    exploration.setVirtualMove(0, 0);

    if (mode === 'explore') {
      exploration.enabled = true;
      if (prev === 'tour') {
        exploration.syncFromCurrentCamera(true);
      } else {
        exploration.syncOrientationFromCamera();
      }
      postProcess.setPhotoOpticalParams(photoMode.getOpticalParams());
    } else if (mode === 'tour') {
      exploration.enabled = false;
      tour.startTour(false);
      postProcess.setPhotoOpticalParams(photoMode.getOpticalParams());
    } else if (mode === 'photo') {
      exploration.enabled = false;
      photoMode.enter();
      ui.syncPhotoControls(photoMode.state);
      postProcess.setPhotoOpticalParams(photoMode.getOpticalParams());
    }
    ui.setModeUI(mode);
  };

  const selectViewpoint = (vp: SceneManifestViewpoint, instant = false) => {
    if (mode === 'tour') {
      switchMode('explore');
    }
    if (mode === 'photo') {
      if (instant) {
        tour.snapToViewpoint(vp);
        photoMode.syncFromCamera();
        photoMode.state.focalLengthMm = vp.focalMm;
        photoMode.applyCameraOptics();
        ui.syncPhotoControls(photoMode.state);
      } else {
        tour.flyToViewpoint(vp, 1.35, () => {
          photoMode.syncFromCamera();
          photoMode.state.focalLengthMm = vp.focalMm;
          photoMode.applyCameraOptics();
          ui.syncPhotoControls(photoMode.state);
        });
      }
      return;
    }

    // Exploration mode: smoothly glide to scenic viewpoint
    exploration.enabled = false;
    if (instant) {
      tour.snapToViewpoint(vp);
      exploration.teleportPose(new THREE.Vector3(...vp.position), new THREE.Vector3(...vp.target));
      exploration.enabled = true;
    } else {
      tour.flyToViewpoint(vp, 1.55, () => {
        exploration.teleportPose(new THREE.Vector3(...vp.position), new THREE.Vector3(...vp.target));
        exploration.enabled = true;
      });
    }
  };

  let lastFrameDrawCalls = 0;
  let lastFrameTriangles = 0;
  const frameLanternColor = new THREE.Color();

  const renderSingleFrame = (dt: number) => {
    renderer.info.reset();
    const preset = LIGHTING_PRESETS[currentLighting];
    const dpr = renderer.getPixelRatio();
    frameLanternColor.set(preset.lanternColor);
    const liveWind = preset.windStrength * (0.45 + 0.75 * atmo.snow);
    sharedUniforms.uTime.value = simTime;
    sharedUniforms.uWind.value = liveWind;
    envSystem.update(simTime, camera.position);
    lightingRig.update(simTime, camera.position);
    snowSystem.setLampPositions(lightingRig.getLampPositions(), lightingRig.getLampCount());
    riverWater.uniforms.uTime.value = simTime;
    waterfall.update(simTime, preset.moonColor, preset.fogColor, preset.fogDensity * atmo.fog);
    snowSystem.update(
      simTime,
      camera.position,
      dpr,
      atmo.snow,
      liveWind,
      frameLanternColor,
      atmo.lantern
    );
    steamSystem.update(simTime, atmo.steam, dpr, frameLanternColor, atmo.lantern);
    riverWater.updateReflection(renderer, scene, camera);
    postProcess.setGrainSeed(simTime);
    postProcess.render(dt);
    lastFrameDrawCalls = renderer.info.render.calls;
    lastFrameTriangles = renderer.info.render.triangles;
  };

  const runHighResCapture = async (autoDownload = true) => {
    if (isCapturingPhoto) return null;
    isCapturingPhoto = true;
    if (autoDownload) {
      soundscape.triggerShutterSound();
      ui.triggerShutterFlash();
    }
    ui.setPhotoCaptureStatus(ui.getText('photoRendering'));

    try {
      const loc = LOCALE_BUNDLES[ui.getLocale()];
      const ps = photoMode.state;
      const filmLabel = loc.filmProfiles[ps.filmProfile] ?? ps.filmProfile;
      const exifLine = `${ps.focalLengthMm}mm · f/${ps.apertureFStop.toFixed(1)} · ${ps.whiteBalanceKelvin}K · ${filmLabel}`;
      const result = await captureHighResPhotoPng({
        renderer,
        camera,
        requestedMaxEdge: ps.captureResolution,
        aspectId: ps.aspectRatio,
        focalLengthMm: ps.focalLengthMm,
        supersample: ps.supersample,
        filmSlug: ps.filmProfile,
        postcard: ps.postcardFrame
          ? {
              enabled: true,
              title: loc.postcardTitle,
              subtitle: loc.postcardSubtitle,
              exifLine,
              sealText: loc.postcardSeal,
            }
          : undefined,
        onResizeForCapture: (w, h) => {
          renderer.setSize(w, h, false);
          riverWater.resize(w, h);
          postProcess.setSize(w, h);
          requestShadowUpdate();
        },
        renderFrame: () => {
          riverWater.updateReflection(renderer, scene, camera, true);
          postProcess.render(0);
        },
        onRestoreViewport: () => {
          applyRendererViewport();
          riverWater.resize(window.innerWidth, window.innerHeight);
          postProcess.setSize(window.innerWidth, window.innerHeight);
          renderSingleFrame(0);
        },
      });

      if (autoDownload) {
        const url = URL.createObjectURL(result.blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = result.filename;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      }

      const isJa = ui.getLocale() === 'ja';
      const note = result.plan.downscaledForVram
        ? isJa
          ? `保存完了 ${result.plan.width}×${result.plan.height} PNG（VRAM保護 + ${result.plan.accumulationFrames}フレームAA）`
          : `已安全拍攝 ${result.plan.width}×${result.plan.height} PNG（自動顯存保護 + ${result.plan.accumulationFrames} 幀 AA）`
        : isJa
          ? `撮影完了 ${result.plan.width}×${result.plan.height} PNG（${result.plan.accumulationFrames}フレームAA）`
          : `已拍攝 ${result.plan.width}×${result.plan.height} PNG（${result.plan.accumulationFrames} 幀抗鋸齒）`;
      ui.setPhotoCaptureStatus(note);
      ui.announce(note);
      return result;
    } catch (err) {
      console.error('Photo capture failed:', err);
      ui.setPhotoCaptureStatus(ui.getText('photoFailed'));
      return null;
    } finally {
      isCapturingPhoto = false;
    }
  };

  ui = new UIController(
    {
      onSelectLighting: (id) => applyLightingPreset(id, true),
      onSelectQuality: (tier) => applyQualityTier(tier),
      onAtmosphereChange: (patch) => {
        Object.assign(atmo, patch);
        const p = LIGHTING_PRESETS[currentLighting];
        envSystem.applyPreset(p, atmo.fog);
        lightingRig.setLanternWarmthScale(atmo.lantern);
        riverWater.uniforms.uFogDensity.value = p.fogDensity * atmo.fog;
      },
      onModeChange: (m) => switchMode(m),
      onSelectViewpoint: (vp) => selectViewpoint(vp, false),
      onTogglePointerLock: () => {
        if (mode !== 'explore') switchMode('explore');
        exploration.togglePointerLock();
      },
      onResetSpawn: () => {
        if (mode !== 'explore') switchMode('explore');
        tour.cancelTransition();
        exploration.resetToSpawn();
        exploration.enabled = true;
      },
      onResetScene: () => {
        applyLightingPreset(DEFAULT_LIGHTING_PRESET, true);
        if (mode !== 'explore') switchMode('explore');
        exploration.resetToSpawn();
      },
      onToggleAudio: () => soundscape.toggleMute(),
      onSelectBgmTrack: async (id: BgmTrackId) => {
        await soundscape.selectTrack(id);
        ui.syncBgmTrackButtons(id);
      },
      onVolumeChange: (v) => soundscape.setVolume(v),
      onTourControl: (action, value) => {
        if (action === 'prev') tour.stepNode(-1);
        else if (action === 'next') tour.stepNode(1);
        else if (action === 'pause') tour.togglePause();
        else if (action === 'speed' && value) tour.speed = value;
        ui.setTourReadout(tour.getCurrentSegmentIndex(), tour.getNodeCount(), tour.paused);
      },
      onExplorationSettingsChange: (patch) => {
        Object.assign(exploration.settings, patch);
      },
      onPhotoStateChange: (patch) => {
        Object.assign(photoMode.state, patch);
        photoMode.applyCameraOptics();
        postProcess.setPhotoOpticalParams(photoMode.getOpticalParams());
        ui.syncPhotoControls(photoMode.state);
      },
      onCapturePhoto: async () => {
        await runHighResCapture(true);
      },
      onToggleUiHidden: (hidden) => {
        photoMode.state.uiHidden = hidden;
      },
      onVirtualMove: (forward, right) => {
        if (mode === 'tour' && Math.hypot(forward, right) > 0.08) {
          switchMode('explore');
        }
        exploration.setVirtualMove(forward, right);
      },
    },
    manifest.viewpoints
  );

  photoMode.setOnStateChange((state) => {
    ui.syncPhotoControls(state);
    postProcess.setPhotoOpticalParams(photoMode.getOpticalParams());
  });
  photoMode.setOnFocusPick((clientX, clientY, dist) => {
    ui.showFocusReticle(clientX, clientY, dist);
  });

  exploration.setCallbacks({
    onUserInput: () => {
      // Seamless manual takeover if user presses WASD during Guided Cinematic Tour
      if (mode === 'tour') {
        switchMode('explore');
      } else if (tour.isTransitioning()) {
        tour.cancelTransition();
        exploration.enabled = true;
        exploration.syncFromCurrentCamera(true);
      }
    },
    onPointerLockChange: (locked) => ui.setPointerLockState(locked),
  });

  // Global keyboard shortcuts (1-8 viewpoints, P photo mode, H hide UI)
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) {
      return;
    }
    if (e.code === 'KeyH') {
      ui.setUiHidden(!ui.isUiHidden());
    } else if (e.code === 'KeyP') {
      switchMode(mode === 'photo' ? 'explore' : 'photo');
    } else if (e.key >= '1' && e.key <= '8') {
      const idx = Number(e.key) - 1;
      const vp = manifest.viewpoints[idx];
      if (vp) selectViewpoint(vp, false);
    }
  });

  const handleViewportResize = () => {
    if (isCapturingPhoto) return;
    if (mode === 'photo' && !canUsePhotoMode()) {
      switchMode('explore');
    }
    camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    if (mode === 'explore' && !tour.isTransitioning()) {
      camera.fov = computeResponsiveExploreFov(exploration.settings.fov, camera.aspect);
    }
    camera.updateProjectionMatrix();
    applyRendererViewport();
    riverWater.resize(window.innerWidth, window.innerHeight);
    postProcess.setSize(window.innerWidth, window.innerHeight);
    if (mode === 'photo') {
      photoMode.applyCameraOptics();
      ui.updatePhotoCropOverlay(photoMode.state.aspectRatio, photoMode.state.grid);
    }
  };
  window.addEventListener('resize', handleViewportResize);
  window.addEventListener('orientationchange', () => {
    window.setTimeout(handleViewportResize, 140);
  });

  // Initialize Blue Hour + device-appropriate quality preset and snap cleanly to Main Bridge hero framing
  applyQualityTier(currentQuality);
  applyLightingPreset(DEFAULT_LIGHTING_PRESET, true);
  if (manifest.viewpoints[0]) {
    selectViewpoint(manifest.viewpoints[0], true);
  }

  const loadTimeMs = Math.round(performance.now() - tStart);
  isReady = true;
  ui.setLoadingProgress(1, ui.getText('loadingReady'));
  ui.finishLoading();
  ui.showOpeningTitle();

  // Expose deterministic QA & visual verification interface for automated browser evaluation
  window.__GINZAN_APP__ = {
    getStats: () => ({
      ready: isReady,
      fps: Math.round(smoothedFps),
      frameTimeMs: Number(smoothedFrameMs.toFixed(2)),
      drawCalls: lastFrameDrawCalls,
      triangles: lastFrameTriangles,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      qualityTier: currentQuality,
      lightingPreset: currentLighting,
      mode,
      viewpoints: manifest.viewpoints.map((v) => v.id),
      loadTimeMs,
    }),
    setLightingPreset: (id) => {
      applyLightingPreset(id, true);
      renderSingleFrame(0);
    },
    setQualityTier: (tier) => {
      applyQualityTier(tier);
      renderSingleFrame(0);
    },
    snapViewpoint: (id) => {
      const vp = manifest.viewpoints.find((v) => v.id === id);
      if (!vp) return false;
      selectViewpoint(vp, true);
      renderSingleFrame(0);
      return true;
    },
    setMode: (m) => {
      switchMode(m);
      renderSingleFrame(0);
    },
    setPhotoState: (patch) => {
      Object.assign(photoMode.state, patch);
      photoMode.applyCameraOptics();
      postProcess.setPhotoOpticalParams(photoMode.getOpticalParams());
      ui.syncPhotoControls(photoMode.state);
      renderSingleFrame(0);
    },
    setUiHidden: (hidden, qaClean = false) => ui.setUiHidden(hidden, qaClean),
    setAtmosphere: (patch) => {
      Object.assign(atmo, patch);
      const p = LIGHTING_PRESETS[currentLighting];
      envSystem.applyPreset(p, atmo.fog);
      lightingRig.setLanternWarmthScale(atmo.lantern);
      riverWater.uniforms.uFogDensity.value = p.fogDensity * atmo.fog;
      ui.syncAtmosphereSliders(atmo);
      renderSingleFrame(0);
    },
    setCameraRaw: (pos, target, fov) => {
      tour.stopTour();
      tour.cancelTransition();
      exploration.enabled = false;
      camera.position.set(...pos);
      camera.up.set(0, 1, 0);
      camera.lookAt(...target);
      if (fov) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      renderSingleFrame(0);
    },
    stepWalkTest: (steps: number, forwardDir: [number, number] = [0, -1], startPos?: [number, number, number]) => {
      const start = startPos ? new THREE.Vector3(...startPos) : exploration.getFeetPosition();
      let cur = start.clone();
      let maxY = cur.y;
      let bridgesCrossed = 0;
      let wasOnBridge = false;
      for (let i = 0; i < steps; i++) {
        const next = cur.clone().add(new THREE.Vector3(forwardDir[0] * 0.45, 0, forwardDir[1] * 0.45));
        const res = collisionWorld.resolveMove(cur, next);
        cur.copy(res.position);
        if (cur.y > maxY) maxY = cur.y;
        if (res.surfaceType === 'bridge' && !wasOnBridge) bridgesCrossed++;
        wasOnBridge = res.surfaceType === 'bridge';
      }
      return {
        start: [Number(start.x.toFixed(2)), Number(start.y.toFixed(2)), Number(start.z.toFixed(2))],
        end: [Number(cur.x.toFixed(2)), Number(cur.y.toFixed(2)), Number(cur.z.toFixed(2))],
        maxY: Number(maxY.toFixed(3)),
        bridgesCrossed,
      };
    },
    captureCanvasDataUrl: () => {
      renderSingleFrame(0);
      return canvas.toDataURL('image/png');
    },
    benchmarkRenderMs: (frames = 24) => {
      const gl = renderer.getContext();
      // Warmup 2 frames
      renderSingleFrame(0.016);
      renderSingleFrame(0.016);
      gl.finish();
      const t0 = performance.now();
      for (let i = 0; i < frames; i++) {
        simTime += 0.016;
        renderSingleFrame(0.016);
      }
      gl.finish();
      const avgMs = (performance.now() - t0) / frames;
      return {
        avgMs: Number(avgMs.toFixed(2)),
        estFps: Math.round(1000 / Math.max(0.1, avgMs)),
        drawCalls: lastFrameDrawCalls,
        triangles: lastFrameTriangles,
        textures: renderer.info.memory.textures,
      };
    },
    testCapture4K: async (postcard = false) => {
      const prevMode = mode;
      const prevPostcard = photoMode.state.postcardFrame;
      if (mode !== 'photo') switchMode('photo');
      photoMode.state.captureResolution = 3840;
      photoMode.state.supersample = 1;
      photoMode.state.postcardFrame = postcard;
      const res = await runHighResCapture(false);
      photoMode.state.postcardFrame = prevPostcard;
      if (prevMode !== 'photo') switchMode(prevMode);
      if (!res) throw new Error('4K capture failed');
      return {
        width: res.plan.width,
        height: res.plan.height,
        outputWidth: res.outputWidth,
        outputHeight: res.outputHeight,
        bytes: res.blob.size,
        downscaled: res.plan.downscaledForVram,
        filename: res.filename,
      };
    },
    getCameraFov: () => Number(camera.fov.toFixed(2)),
    getFeetPos: () => {
      const f = exploration.getFeetPosition();
      return [Number(f.x.toFixed(2)), Number(f.y.toFixed(2)), Number(f.z.toFixed(2))];
    },
    setTouchOverride: (touch) => {
      isTouchDevice = touch;
      ui.setTouchDeviceOverride(touch);
      if (mode === 'photo' && !canUsePhotoMode()) {
        switchMode('explore');
      }
    },
    setVirtualMove: (forward, right) => {
      exploration.setVirtualMove(forward, right);
    },
    getWalkSpeed: () => exploration.settings.moveSpeedMultiplier,
    getAudioState: () => ({
      muted: soundscape.isMuted(),
      track: soundscape.getTrack(),
      volume: soundscape.getVolume(),
    }),
    selectBgmTrack: async (id: BgmTrackId) => {
      await soundscape.selectTrack(id);
      ui.syncBgmTrackButtons(id);
    },
  };

  // Main Animation Loop
  let prevTime = performance.now();
  let perfHudCounter = 0;

  const tick = (now: number) => {
    requestAnimationFrame(tick);
    if (isCapturingPhoto || isContextLost) return;

    const rawDt = Math.min((now - prevTime) / 1000, 0.1);
    prevTime = now;

    if (rawDt > 0.0001) {
      const instFps = 1 / rawDt;
      smoothedFps = smoothedFps * 0.92 + instFps * 0.08;
      smoothedFrameMs = smoothedFrameMs * 0.92 + rawDt * 1000 * 0.08;
    }

    const timeScale = mode === 'photo' ? photoMode.state.timeScale : 1.0;
    simTime += rawDt * timeScale;

    if (mode === 'photo') {
      photoMode.update(rawDt);
      if (tour.isTransitioning()) tour.update(rawDt);
    } else if (mode === 'tour') {
      tour.update(rawDt);
      ui.setTourReadout(tour.getCurrentSegmentIndex(), tour.getNodeCount(), tour.paused);
    } else {
      if (tour.isTransitioning()) tour.update(rawDt);
      else exploration.update(rawDt);
    }

    ui.updateHotspotProjections(camera);

    renderSingleFrame(rawDt);

    perfHudCounter++;
    if (perfHudCounter % 15 === 0) {
      const mInfo = renderer.info.memory;
      ui.setPerfText(
        `${Math.round(smoothedFps)} FPS · ${smoothedFrameMs.toFixed(1)}ms · ${lastFrameDrawCalls} DC · ${(lastFrameTriangles / 1000).toFixed(0)}k tri · ${mInfo.textures} tex`
      );
    }
  };

  requestAnimationFrame(tick);
}

bootstrap().catch((err) => {
  console.error('Ginzan Onsen initialization failed:', err);
  const el = document.getElementById('load-status');
  if (el) el.textContent = `載入發生錯誤：${err instanceof Error ? err.message : String(err)}`;
});
