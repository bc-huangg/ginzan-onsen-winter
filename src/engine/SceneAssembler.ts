import * as THREE from 'three';
import { AssetLoader, type SceneManifest } from './AssetLoader';
import { LightingRig } from './LightingRig';
import { SharedMaterialLibrary } from './SharedMaterialLibrary';
import { REFLECTION_LAYER } from '../shaders/RiverWaterShader';
import { applyUv1Lightmap, type SharedMaterialUniforms } from '../shaders/MaterialEnhancers';
import { getInitialLocale, LOCALE_BUNDLES } from '../config/i18n';

export interface AssembledSceneResult {
  collisionRoot: THREE.Object3D;
  totalTriangles: number;
  loadedAssets: number;
}

/**
 * Reconstructs the Ginzan Onsen street precisely from Blender's scene_manifest.json:
 * - Loads lean Meshopt-compressed GLBs (zero duplicated embedded textures!)
 * - Maps every placeholder material slot onto the single shared GPU-compressed KTX2 SharedMaterialLibrary
 * - Binds per-hero verified Linear Cycles UV1 AO Lightmaps without duplicating GPU PBR textures
 * - Builds true InstancedMeshes for repeated Taisho gas lamps
 * - Tags reflection-eligible facades onto REFLECTION_LAYER (1) for zero-recursion river reflections
 */
export class SceneAssembler {
  private readonly loader: AssetLoader;
  private readonly scene: THREE.Scene;
  private readonly lightingRig: LightingRig;
  private readonly sharedUniforms: SharedMaterialUniforms;
  public readonly materialLib = new SharedMaterialLibrary();

  constructor(
    loader: AssetLoader,
    scene: THREE.Scene,
    lightingRig: LightingRig,
    sharedUniforms: SharedMaterialUniforms
  ) {
    this.loader = loader;
    this.scene = scene;
    this.lightingRig = lightingRig;
    this.sharedUniforms = sharedUniforms;
  }

  public async assemble(
    manifest: SceneManifest,
    onProgress?: (fraction: number, message: string) => void
  ): Promise<AssembledSceneResult> {
    const loc = LOCALE_BUNDLES[getInitialLocale()];
    const totalJobs = manifest.models.length + manifest.instancedProps.length + 2;
    let done = 0;
    const report = (msg: string) => {
      done++;
      onProgress?.(Math.min(1, done / totalJobs), msg);
    };

    // 0. Initialize dynamic lighting pool & load the single shared KTX2 PBR material library once!
    this.lightingRig.initFromManifest(this.scene, manifest.lights);
    await this.materialLib.load(this.loader, this.sharedUniforms);
    for (const em of this.materialLib.getEmissiveMaterials()) {
      this.lightingRig.registerEmissiveMaterial(em);
    }
    report(loc.loadingMaterials);

    const resolveSharedMaterial = (meshName: string, orig: THREE.Material): THREE.Material => {
      const shared = this.materialLib.resolveForMesh(meshName, orig.name);
      if (shared) {
        orig.dispose();
        return shared;
      }
      console.warn(`[SceneAssembler] Unmatched material slot on mesh "${meshName}" (mat="${orig.name}")`);
      return orig;
    };

    let totalTriangles = 0;

    // 1. Load modular architectural & infrastructure GLBs
    for (const modelSpec of manifest.models) {
      const gltf = await this.loader.loadGLB(modelSpec.url);
      const root = gltf.scene;
      root.name = modelSpec.id;
      root.position.set(...modelSpec.position);
      root.rotation.set(...modelSpec.rotation);
      root.scale.set(...modelSpec.scale);

      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        obj.castShadow = modelSpec.castShadow;
        obj.receiveShadow = modelSpec.receiveShadow;
        if (modelSpec.inReflection) {
          obj.layers.enable(REFLECTION_LAYER);
        }

        const idx = obj.geometry.getIndex();
        const pos = obj.geometry.getAttribute('position');
        if (idx) totalTriangles += idx.count / 3;
        else if (pos) totalTriangles += pos.count / 3;

        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map((m) => resolveSharedMaterial(obj.name, m));
        } else if (obj.material) {
          obj.material = resolveSharedMaterial(obj.name, obj.material);
        }
      });

      // Bind verified Linear Cycles UV1 AO Lightmap for hero assets (clones lightweight Material wrapper, shares 100% KTX2 textures!)
      if (modelSpec.lightMap) {
        try {
          const lmTex = await this.loader.loadTextureWithKtx2Fallback(modelSpec.lightMap, THREE.LinearSRGBColorSpace);
          const updatedMats = applyUv1Lightmap(root, lmTex, 0.68, this.sharedUniforms);
          this.lightingRig.registerLightmappedMaterials(updatedMats);
        } catch (err) {
          console.warn(`Optional lightmap skipped for ${modelSpec.id}:`, err);
        }
      }

      this.scene.add(root);
      report(loc.loadingModel(modelSpec.id));
    }

    // 2. Build InstancedMeshes for repeated modular props (e.g., Ginzan Gas Lamps)
    const dummy = new THREE.Object3D();
    const finalMat = new THREE.Matrix4();
    for (const propSpec of manifest.instancedProps) {
      const gltf = await this.loader.loadGLB(propSpec.url);
      const count = propSpec.instances.length;
      const propGroup = new THREE.Group();
      propGroup.name = `Instanced_${propSpec.id}`;

      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const resolvedMat = Array.isArray(obj.material)
          ? obj.material.map((m) => resolveSharedMaterial(obj.name, m))
          : resolveSharedMaterial(obj.name, obj.material);

        const inst = new THREE.InstancedMesh(obj.geometry, resolvedMat, count);
        inst.castShadow = true;
        inst.receiveShadow = true;
        if (propSpec.inReflection) inst.layers.enable(REFLECTION_LAYER);

        // Preserve Meshopt/glTF node local-to-world dequantization transform on every instance!
        for (let i = 0; i < count; i++) {
          const t = propSpec.instances[i];
          dummy.position.set(...t.position);
          dummy.rotation.set(0, t.rotationY, 0);
          dummy.scale.setScalar(t.scale);
          dummy.updateMatrix();
          finalMat.multiplyMatrices(dummy.matrix, obj.matrixWorld);
          inst.setMatrixAt(i, finalMat);
        }
        inst.instanceMatrix.needsUpdate = true;
        propGroup.add(inst);

        const idx = obj.geometry.getIndex();
        const pos = obj.geometry.getAttribute('position');
        const baseTris = idx ? idx.count / 3 : pos ? pos.count / 3 : 0;
        totalTriangles += baseTris * count;
      });

      this.scene.add(propGroup);
      report(loc.loadingProp(propSpec.id, count));
    }

    // 3. Load independent watertight collision proxy (kept invisible, fed directly to three-mesh-bvh)
    const collGltf = await this.loader.loadGLB(manifest.collisionProxyUrl);
    const collisionRoot = collGltf.scene;
    collisionRoot.name = 'CollisionProxyRoot';
    collisionRoot.visible = false;
    collisionRoot.updateMatrixWorld(true);
    report(loc.loadingCollision);

    return {
      collisionRoot,
      totalTriangles: Math.round(totalTriangles),
      loadedAssets: totalJobs,
    };
  }
}
