import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export interface SceneManifestModel {
  id: string;
  url: string;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  lightMap?: string;
  inReflection: boolean;
  castShadow: boolean;
  receiveShadow: boolean;
}

export interface SceneManifestInstancedProp {
  id: string;
  url: string;
  inReflection: boolean;
  instances: Array<{
    position: [number, number, number];
    rotationY: number;
    scale: number;
  }>;
}

export interface SceneManifestLight {
  id: string;
  position: [number, number, number];
  color: string;
  intensity: number;
  distance: number;
  decay: number;
  haloScale: number;
  priority: number;
}

export interface SceneManifestViewpoint {
  id: string;
  label: string;
  shortcut: string;
  position: [number, number, number];
  target: [number, number, number];
  focalMm: number;
}

export interface SceneManifestTourNode {
  position: [number, number, number];
  target: [number, number, number];
  duration: number;
}

export interface SceneManifest {
  version: string;
  coordinateSystem: string;
  spawn: {
    position: [number, number, number];
    lookAt: [number, number, number];
  };
  models: SceneManifestModel[];
  collisionProxyUrl: string;
  instancedProps: SceneManifestInstancedProp[];
  lights: SceneManifestLight[];
  steamEmitters: Array<{ position: [number, number, number]; radius: number; rate: number }>;
  viewpoints: SceneManifestViewpoint[];
  tourNodes: SceneManifestTourNode[];
}

/**
 * Unified AssetLoader with offline Meshopt and Basis/KTX2 transcoding support.
 * Loads standalone GPU-compressed KTX2 textures automatically with transparent WebP/PNG fallback.
 */
export class AssetLoader {
  private readonly gltfLoader: GLTFLoader;
  private readonly ktx2Loader: KTX2Loader;
  private readonly textureLoader: THREE.TextureLoader;
  private readonly rgbeLoader: RGBELoader;
  private maxAnisotropy = 8;

  constructor(renderer: THREE.WebGLRenderer) {
    this.gltfLoader = new GLTFLoader();

    this.ktx2Loader = new KTX2Loader();
    this.ktx2Loader.setTranscoderPath('/decoders/basis/');
    this.ktx2Loader.detectSupport(renderer);
    this.gltfLoader.setKTX2Loader(this.ktx2Loader);
    this.gltfLoader.setMeshoptDecoder(MeshoptDecoder);

    this.textureLoader = new THREE.TextureLoader();
    this.rgbeLoader = new RGBELoader();
  }

  public setMaxAnisotropy(val: number): void {
    this.maxAnisotropy = val;
  }

  public async loadManifest(url = '/data/scene_manifest.json'): Promise<SceneManifest> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch scene manifest (${res.status}): ${url}`);
    return (await res.json()) as SceneManifest;
  }

  public loadGLB(url: string): Promise<GLTF> {
    return new Promise((resolve, reject) => {
      this.gltfLoader.load(
        url,
        (gltf) => {
          gltf.scene.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (const m of mats) {
                if (m instanceof THREE.MeshStandardMaterial) {
                  for (const tex of [m.map, m.normalMap, m.roughnessMap, m.aoMap, m.emissiveMap]) {
                    if (tex) tex.anisotropy = this.maxAnisotropy;
                  }
                }
              }
            }
          });
          resolve(gltf);
        },
        undefined,
        reject
      );
    });
  }

  /**
   * Attempts GPU-compressed .ktx2 first, falling back cleanly to .webp then original .png.
   */
  public async loadTextureWithKtx2Fallback(
    pngUrl: string,
    colorSpace: THREE.ColorSpace = THREE.LinearSRGBColorSpace
  ): Promise<THREE.Texture> {
    const ktx2Url = pngUrl.replace(/\.(png|jpe?g)$/i, '.ktx2');
    const webpUrl = pngUrl.replace(/\.(png|jpe?g)$/i, '.webp');

    const tryKtx2 = () =>
      new Promise<THREE.Texture>((resolve, reject) => {
        this.ktx2Loader.load(ktx2Url, resolve, undefined, reject);
      });

    const tryRegular = (u: string) =>
      new Promise<THREE.Texture>((resolve, reject) => {
        this.textureLoader.load(u, resolve, undefined, reject);
      });

    let tex: THREE.Texture;
    try {
      tex = await tryKtx2();
    } catch {
      try {
        tex = await tryRegular(webpUrl);
        tex.flipY = false; // Match glTF / KTX2 top-left V=0 UV convention
      } catch {
        tex = await tryRegular(pngUrl);
        tex.flipY = false;
      }
    }
    tex.colorSpace = colorSpace;
    tex.anisotropy = this.maxAnisotropy;
    return tex;
  }

  public async loadHdriEnv(renderer: THREE.WebGLRenderer, url: string): Promise<THREE.Texture> {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const hdr = await new Promise<THREE.DataTexture>((resolve, reject) => {
      this.rgbeLoader.load(url, resolve, undefined, reject);
    });
    const envRT = pmrem.fromEquirectangular(hdr);
    hdr.dispose();
    pmrem.dispose();
    return envRT.texture;
  }

  public dispose(): void {
    this.ktx2Loader.dispose();
  }
}
