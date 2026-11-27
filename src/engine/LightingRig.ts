import * as THREE from 'three';
import { type LightingPresetConfig } from '../config/lightingPresets';
import { type SceneManifestLight } from './AssetLoader';
import { LanternHaloSystem } from '../shaders/LanternHaloShader';
import { MAX_SHADER_LAMPS, type SharedMaterialUniforms } from '../shaders/MaterialEnhancers';

interface PooledLightEntry {
  spec: SceneManifestLight;
  posVec: THREE.Vector3;
  light: THREE.PointLight;
  baseColor: THREE.Color;
  isCoolAccent: boolean;
}

/**
 * Physically-based Night Lighting Rig:
 * - Cold moonlight DirectionalLight with tightly fitted PCFSoft shadow frustum
 * - Subtle winter sky HemisphereLight + Blue Hour HDRI environment reflections
 * - Distance-prioritized warm PointLight pool (2400K-2700K, physical decay=2)
 *   so local gas lamps & porch entrances genuinely illuminate snow, railings & wet stone
 * - Depth-tested volumetric winter-air scattering halos via LanternHaloSystem
 */
export class LightingRig {
  public readonly moonLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly haloSystem = new LanternHaloSystem();

  private pooledLights: PooledLightEntry[] = [];
  private emissiveMaterials: Array<{ mat: THREE.MeshStandardMaterial; baseIntensity: number }> = [];
  private lightmappedMaterials: THREE.MeshStandardMaterial[] = [];
  private sharedUniforms: SharedMaterialUniforms;

  private maxActivePointLights = 16;
  private lanternUserScale = 1.0;
  private currentPreset: LightingPresetConfig | null = null;
  private allLampWorldPositions: THREE.Vector3[] = [];
  private lampRankScratch: Array<{ pos: THREE.Vector3; d2: number }> = [];
  private scoredScratch: Array<{ entry: PooledLightEntry; idx: number; score: number }> = [];
  private activeShaderLampPositions: THREE.Vector3[] = Array.from(
    { length: MAX_SHADER_LAMPS },
    () => new THREE.Vector3(0, -100, 0)
  );
  private activeShaderLampCount = 0;
  private lastLampSyncCamPos = new THREE.Vector3(Infinity, Infinity, Infinity);
  private readonly tmpLanternCol = new THREE.Color();
  private readonly tmpMoonCol = new THREE.Color();

  constructor(scene: THREE.Scene, sharedUniforms: SharedMaterialUniforms) {
    this.sharedUniforms = sharedUniforms;

    this.moonLight = new THREE.DirectionalLight('#98bce8', 1.05);
    this.moonLight.position.set(26, 42, 18);
    this.moonLight.castShadow = true;
    this.moonLight.shadow.mapSize.set(2048, 2048);
    this.moonLight.shadow.camera.near = 6;
    this.moonLight.shadow.camera.far = 148;
    const d = 52;
    this.moonLight.shadow.camera.left = -d;
    this.moonLight.shadow.camera.right = d;
    this.moonLight.shadow.camera.top = d;
    this.moonLight.shadow.camera.bottom = -d;
    this.moonLight.shadow.bias = -0.00045;
    this.moonLight.shadow.normalBias = 0.032;
    scene.add(this.moonLight);
    scene.add(this.moonLight.target);

    this.hemiLight = new THREE.HemisphereLight('#36588a', '#1b1a24', 0.62);
    scene.add(this.hemiLight);
    scene.add(this.haloSystem.group);
  }

  public initFromManifest(scene: THREE.Scene, lightSpecs: SceneManifestLight[]): void {
    this.allLampWorldPositions = [];
    this.lampRankScratch = [];
    this.scoredScratch = [];
    this.lastLampSyncCamPos.set(Infinity, Infinity, Infinity);

    for (const spec of lightSpecs) {
      const baseColor = new THREE.Color(spec.color);
      const isCoolAccent = spec.id.includes('waterfall') || baseColor.b > baseColor.r * 1.15;
      const light = new THREE.PointLight(baseColor, spec.intensity, spec.distance, spec.decay);
      light.position.set(...spec.position);
      light.castShadow = false; // Directional moon handles crisp scene shadow; N8AO + baked UV1 AO grounds crevices
      scene.add(light);

      const posVec = new THREE.Vector3(...spec.position);
      const entry: PooledLightEntry = { spec, posVec, light, baseColor, isCoolAccent };
      const idx = this.pooledLights.push(entry) - 1;
      this.scoredScratch.push({ entry, idx, score: 0 });

      if (spec.haloScale > 0) {
        this.haloSystem.addHalo(spec.position, spec.haloScale);
        if (!isCoolAccent) {
          const cloned = posVec.clone();
          this.allLampWorldPositions.push(cloned);
          this.lampRankScratch.push({ pos: cloned, d2: 0 });
        }
      }
    }

    // Seed shader lamp slots around default street center before first update()
    this.syncNearestShaderLamps(new THREE.Vector3(0, 2, 10), true);
  }

  private syncNearestShaderLamps(cameraPos: THREE.Vector3, force = false): void {
    const total = this.lampRankScratch.length;
    if (total === 0) return;
    if (!force && cameraPos.distanceToSquared(this.lastLampSyncCamPos) <= 0.04) return;
    this.lastLampSyncCamPos.copy(cameraPos);

    for (let i = 0; i < total; i++) {
      this.lampRankScratch[i].d2 = this.lampRankScratch[i].pos.distanceToSquared(cameraPos);
    }
    this.lampRankScratch.sort((a, b) => a.d2 - b.d2);

    const count = Math.min(total, MAX_SHADER_LAMPS);
    this.activeShaderLampCount = count;
    for (let i = 0; i < count; i++) {
      const pos = this.lampRankScratch[i].pos;
      this.sharedUniforms.uLampPositions.value[i].copy(pos);
      this.activeShaderLampPositions[i].copy(pos);
    }
    this.sharedUniforms.uLampCount.value = count;
  }

  public getLampPositions(): THREE.Vector3[] {
    return this.activeShaderLampPositions;
  }

  public getLampCount(): number {
    return this.activeShaderLampCount;
  }

  public registerEmissiveMaterial(mat: THREE.MeshStandardMaterial): void {
    const baseIntensity = mat.emissiveIntensity > 0 ? mat.emissiveIntensity : 1.8;
    this.emissiveMaterials.push({ mat, baseIntensity });
  }

  public registerLightmappedMaterials(mats: THREE.MeshStandardMaterial[]): void {
    this.lightmappedMaterials.push(...mats);
  }

  public setShadowMapSize(size: number): void {
    if (this.moonLight.shadow.mapSize.x !== size) {
      this.moonLight.shadow.mapSize.set(size, size);
      if (this.moonLight.shadow.map) {
        this.moonLight.shadow.map.dispose();
        this.moonLight.shadow.map = null;
      }
    }
  }

  public setMaxPointLights(maxCount: number): void {
    this.maxActivePointLights = maxCount;
  }

  public setLanternWarmthScale(scale: number): void {
    this.lanternUserScale = scale;
    this.refreshDynamicIntensities();
  }

  public applyPreset(preset: LightingPresetConfig, scene: THREE.Scene): void {
    this.currentPreset = preset;
    this.moonLight.color.set(preset.moonColor);
    this.moonLight.intensity = preset.moonIntensity;
    this.moonLight.position.set(...preset.moonPosition);

    this.hemiLight.color.set(preset.hemiSkyColor);
    this.hemiLight.groundColor.set(preset.hemiGroundColor);
    this.hemiLight.intensity = preset.hemiIntensity;

    scene.environmentIntensity = preset.envMapIntensity;

    for (const m of this.lightmappedMaterials) {
      const isSnow = m.name.toLowerCase().includes('snow');
      m.aoMapIntensity = preset.lightMapIntensity * (isSnow ? 0.36 : 0.72);
    }

    this.sharedUniforms.uLampColor.value.set(preset.lanternColor);
    this.refreshDynamicIntensities();
  }

  private refreshDynamicIntensities(): void {
    const p = this.currentPreset;
    const presetLantern = p ? p.lanternIntensityScale : 1.0;
    const presetWin = p ? p.windowEmissiveScale : 1.0;
    const presetHalo = p ? p.haloOpacityScale : 0.85;
    this.tmpLanternCol.set(p ? p.lanternColor : '#ffad52');

    const combinedLantern = presetLantern * this.lanternUserScale;
    this.sharedUniforms.uLampWarmth.value = combinedLantern;

    const moonScale = p ? Math.max(0.55, p.moonIntensity) : 1.0;
    this.tmpMoonCol.set(p ? p.moonColor : '#8cb8f0');

    for (const entry of this.pooledLights) {
      if (entry.isCoolAccent) {
        entry.light.color.copy(entry.baseColor).lerp(this.tmpMoonCol, 0.25);
        entry.light.intensity = entry.spec.intensity * moonScale;
      } else {
        entry.light.color.copy(this.tmpLanternCol);
        entry.light.intensity = entry.spec.intensity * combinedLantern;
      }
    }

    for (const item of this.emissiveMaterials) {
      item.mat.emissiveIntensity = item.baseIntensity * presetWin * (0.45 + 0.55 * this.lanternUserScale);
    }

    this.haloSystem.update(this.tmpLanternCol, 0.24 * presetHalo * this.lanternUserScale);
  }

  /**
   * Distance-prioritized active point light pooling + dynamic nearest-16 shader lamp sync (zero per-frame allocs)
   */
  public update(simTime: number, cameraPos: THREE.Vector3): void {
    this.syncNearestShaderLamps(cameraPos);

    // Score each light in-place by priority & inverse distance so closest hero lamps always stay lit
    const scored = this.scoredScratch;
    for (let i = 0; i < scored.length; i++) {
      const item = scored[i];
      item.score = item.entry.spec.priority * 100 - item.entry.posVec.distanceTo(cameraPos);
    }
    scored.sort((a, b) => b.score - a.score);

    const p = this.currentPreset;
    const baseScale = (p ? p.lanternIntensityScale : 1.0) * this.lanternUserScale;
    const moonScale = p ? Math.max(0.55, p.moonIntensity) : 1.0;

    for (let rank = 0; rank < scored.length; rank++) {
      const { entry, idx } = scored[rank];
      const active = rank < this.maxActivePointLights;
      entry.light.visible = active;
      if (active) {
        if (entry.isCoolAccent) {
          entry.light.intensity = entry.spec.intensity * moonScale;
        } else {
          // Ultra-subtle realistic gas lamp flicker (±2.5%) — pauses smoothly when simTime freezes
          const flicker = 1.0 + 0.024 * Math.sin(simTime * 3.1 + idx * 1.9) * Math.cos(simTime * 1.7 + idx);
          entry.light.intensity = entry.spec.intensity * baseScale * flicker;
        }
      }
    }
  }

  public dispose(): void {
    this.haloSystem.dispose();
  }
}
