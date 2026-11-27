import * as THREE from 'three';

export const REFLECTION_LAYER = 1;

export interface RiverWaterUniforms {
  uTime: { value: number };
  uReflectionMap: { value: THREE.Texture | null };
  uTextureMatrix: { value: THREE.Matrix4 };
  uDeepColor: { value: THREE.Color };
  uShallowColor: { value: THREE.Color };
  uMoonDir: { value: THREE.Vector3 };
  uMoonColor: { value: THREE.Color };
  uLanternColor: { value: THREE.Color };
  uReflectionStrength: { value: number };
  uFogColor: { value: THREE.Color };
  uFogDensity: { value: number };
}

/**
 * Photorealistic Flowing River Shader with True Planar Scene Reflections:
 * - Dedicated non-recursive Reflector RenderTarget (only renders REFLECTION_LAYER:
 *   ryokan facades, warm shoji windows, bridge, gas lamps & sky — excludes water,
 *   snowfall, steam & non-essential tiny props).
 * - Dual-scale downstream FBM wave normals perturbing planar reflection UVs for
 *   authentic Ginzan Onsen elongated shimmering amber water reflections.
 * - Schlick Fresnel + deep cold winter river tint + riverbank/bridge-pier foam.
 */
export class RiverWaterSystem {
  public readonly mesh: THREE.Mesh;
  public readonly material: THREE.ShaderMaterial;
  public readonly uniforms: RiverWaterUniforms;

  private renderTarget: THREE.WebGLRenderTarget;
  private virtualCamera = new THREE.PerspectiveCamera();
  private textureMatrix = new THREE.Matrix4();
  private clipPlane = new THREE.Plane();
  private normal = new THREE.Vector3(0, 1, 0);
  private reflectorWorldPosition = new THREE.Vector3();
  private cameraWorldPosition = new THREE.Vector3();
  private rotationMatrix = new THREE.Matrix4();
  private lookAtPosition = new THREE.Vector3(0, 0, -1);
  private clipVector = new THREE.Vector4();
  private view = new THREE.Vector3();
  private target = new THREE.Vector3();
  private q = new THREE.Vector4();
  private reflectionScale = 0.5;

  constructor(width = 5.85, length = 124.0, waterY = -1.35, zCenter = -9.0) {
    this.renderTarget = this.createTarget(512, 512);

    this.uniforms = {
      uTime: { value: 0 },
      uReflectionMap: { value: this.renderTarget.texture },
      uTextureMatrix: { value: this.textureMatrix },
      uDeepColor: { value: new THREE.Color('#071322') },
      uShallowColor: { value: new THREE.Color('#10243a') },
      uMoonDir: { value: new THREE.Vector3(0.4, 0.78, 0.35).normalize() },
      uMoonColor: { value: new THREE.Color('#98bce8') },
      uLanternColor: { value: new THREE.Color('#ffad52') },
      uReflectionStrength: { value: 0.88 },
      uFogColor: { value: new THREE.Color('#132238') },
      uFogDensity: { value: 0.014 },
    };

    const geo = new THREE.PlaneGeometry(width, length, 48, 260);
    geo.rotateX(-Math.PI / 2);

    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms as unknown as Record<string, THREE.IUniform>,
      vertexShader: /* glsl */ `
        uniform mat4 uTextureMatrix;
        uniform float uTime;
        varying vec4 vReflectUv;
        varying vec3 vWorldPos;
        varying vec2 vUv;

        void main() {
          vUv = uv;
          vec3 pos = position;
          // Subtle physical downstream surface undulation
          float wave = sin(pos.z * 2.4 - uTime * 2.1 + pos.x * 1.3) * 0.014
                     + cos(pos.z * 5.2 - uTime * 3.2 - pos.x * 2.8) * 0.007;
          pos.y += wave;
          vec4 worldPos = modelMatrix * vec4(pos, 1.0);
          vWorldPos = worldPos.xyz;
          vReflectUv = uTextureMatrix * worldPos;
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform sampler2D uReflectionMap;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uMoonDir;
        uniform vec3 uMoonColor;
        uniform vec3 uLanternColor;
        uniform float uReflectionStrength;
        uniform vec3 uFogColor;
        uniform float uFogDensity;

        varying vec4 vReflectUv;
        varying vec3 vWorldPos;
        varying vec2 vUv;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        float fbm(vec2 p) {
          float s = 0.0;
          float amp = 0.5;
          mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 4; i++) {
            s += amp * vnoise(p);
            p = m * p * 2.05;
            amp *= 0.5;
          }
          return s;
        }

        vec3 computeWaveNormal(vec2 xz, float t) {
          // Downstream flow along +Z (north gorge -> south entrance)
          vec2 p1 = vec2(xz.x * 1.45, xz.y * 0.85 - t * 0.92);
          vec2 p2 = vec2(xz.x * 3.1 + 4.1, xz.y * 2.05 - t * 1.45);
          float eps = 0.06;
          float h0 = fbm(p1) * 0.68 + fbm(p2) * 0.32;
          float hx = fbm(p1 + vec2(eps, 0.0)) * 0.68 + fbm(p2 + vec2(eps, 0.0)) * 0.32;
          float hz = fbm(p1 + vec2(0.0, eps)) * 0.68 + fbm(p2 + vec2(0.0, eps)) * 0.32;
          float dX = (h0 - hx) * 1.85;
          float dZ = (h0 - hz) * 2.35;
          return normalize(vec3(dX, 1.0, dZ));
        }

        void main() {
          vec3 N = computeWaveNormal(vWorldPos.xz, uTime);
          vec3 V = normalize(cameraPosition - vWorldPos);
          float NdotV = max(dot(N, V), 0.001);

          // Schlick Fresnel (grazing angles strongly reflect warm buildings & lanterns)
          float fresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 3.8);

          // Project planar reflection with wave-perturbed distortion
          vec2 projUv = vReflectUv.xy / max(vReflectUv.w, 0.0001);
          vec2 rippleDistort = vec2(N.x * 0.052, N.z * 0.088);
          vec2 sampleUv = clamp(projUv + rippleDistort, vec2(0.002), vec2(0.998));

          // 5-tap vertical shimmering ribbon blur matching real long-exposure Ginzan river reflections (P1-4)
          vec3 r0 = texture2D(uReflectionMap, sampleUv).rgb;
          vec3 r1 = texture2D(uReflectionMap, clamp(sampleUv + vec2(0.0, 0.006), 0.002, 0.998)).rgb;
          vec3 r2 = texture2D(uReflectionMap, clamp(sampleUv - vec2(0.0, 0.006), 0.002, 0.998)).rgb;
          vec3 r3 = texture2D(uReflectionMap, clamp(sampleUv + vec2(0.0, 0.016), 0.002, 0.998)).rgb;
          vec3 r4 = texture2D(uReflectionMap, clamp(sampleUv - vec2(0.0, 0.016), 0.002, 0.998)).rgb;
          vec3 reflBase = r0 * 0.34 + (r1 + r2) * 0.21 + (r3 + r4) * 0.12;
          // Preserve & slightly lift warm lantern/window luminance ribbons across cold dark water
          float warmMask = smoothstep(0.32, 1.35, dot(reflBase, vec3(0.45, 0.38, 0.17)));
          vec3 reflColor = reflBase * (1.36 + warmMask * 0.42);

          // Water body depth tint (darker in channel center, slightly lighter rocky edges)
          float bankDist = abs(vWorldPos.x);
          float bankFactor = smoothstep(1.3, 2.75, bankDist);
          vec3 waterBody = mix(uDeepColor, uShallowColor, bankFactor * 0.65);

          // Crisp moonlight specular sparkle along ripples
          vec3 Hmoon = normalize(uMoonDir + V);
          float moonSpec = pow(max(dot(N, Hmoon), 0.0), 110.0) * 0.65;

          // Subtle cold foam along stone embankments, all 3 bridge pier wakes (+24, +2, -25) & waterfall plunge basin (z < -60)
          float edgeFoamNoise = fbm(vec2(vWorldPos.x * 3.8, vWorldPos.z * 2.5 - uTime * 1.1));
          float bankFoam = smoothstep(2.25, 2.76, bankDist) * smoothstep(0.42, 0.78, edgeFoamNoise);
          float pierWake = (
            exp(-pow(vWorldPos.z - 24.0, 2.0) * 0.35)
            + exp(-pow(vWorldPos.z - 2.0, 2.0) * 0.35)
            + exp(-pow(vWorldPos.z + 25.0, 2.0) * 0.35)
          ) * smoothstep(1.9, 2.65, bankDist) * smoothstep(0.45, 0.8, edgeFoamNoise);
          float waterfallBoil = smoothstep(-58.0, -68.0, vWorldPos.z) * smoothstep(0.25, 0.75, edgeFoamNoise);
          float foam = clamp((bankFoam + pierWake * 0.8) * 0.38 + waterfallBoil * 0.65, 0.0, 0.72);

          float reflMix = clamp(mix(0.32, 0.95, fresnel) * uReflectionStrength, 0.28, 0.95);
          vec3 color = mix(waterBody, reflColor, reflMix);
          color += uMoonColor * moonSpec;
          color = mix(color, vec3(0.62, 0.72, 0.84) + uLanternColor * 0.12, foam);

          // Exponential distance fog matching scene atmosphere
          float dist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
          color = mix(color, uFogColor, clamp(fogFactor, 0.0, 0.96));

          gl_FragColor = vec4(color, 1.0);
        }
      `,
      toneMapped: false,
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.position.set(0, waterY, zCenter);
    this.mesh.name = 'GinzanRiverWater';
    this.mesh.receiveShadow = false;
    this.mesh.castShadow = false;
  }

  private createTarget(w: number, h: number): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(Math.max(128, w), Math.max(128, h), {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
      depthBuffer: true,
    });
  }

  public setReflectionScale(scale: number, viewportW: number, viewportH: number): void {
    this.reflectionScale = scale;
    this.resize(viewportW, viewportH);
  }

  public setReflectionUpdateStride(stride: number): void {
    this.reflectionStride = Math.max(1, Math.round(stride));
    this.reflectionFrame = 0;
  }

  public resize(viewportW: number, viewportH: number): void {
    const w = Math.max(128, Math.round(viewportW * this.reflectionScale));
    const h = Math.max(128, Math.round(viewportH * this.reflectionScale));
    if (this.renderTarget.width !== w || this.renderTarget.height !== h) {
      this.renderTarget.setSize(w, h);
    }
  }

  private reflectionStride = 1;
  private reflectionFrame = 0;
  private hasRenderedReflection = false;

  public updateReflection(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    force = false
  ): void {
    if (!force && this.hasRenderedReflection && this.reflectionStride > 1) {
      const idx = this.reflectionFrame++;
      if (idx % this.reflectionStride !== 0) return;
    }
    this.reflectorWorldPosition.setFromMatrixPosition(this.mesh.matrixWorld);
    this.cameraWorldPosition.setFromMatrixPosition(camera.matrixWorld);

    // Skip reflection pass if camera is beneath water plane
    if (this.cameraWorldPosition.y <= this.reflectorWorldPosition.y + 0.05) return;

    this.rotationMatrix.extractRotation(this.mesh.matrixWorld);
    this.normal.set(0, 1, 0).applyMatrix4(this.rotationMatrix);

    this.view.subVectors(this.reflectorWorldPosition, this.cameraWorldPosition);
    if (this.view.dot(this.normal) > 0) return;

    this.view.reflect(this.normal).negate();
    this.view.add(this.reflectorWorldPosition);

    this.rotationMatrix.extractRotation(camera.matrixWorld);
    this.lookAtPosition.set(0, 0, -1).applyMatrix4(this.rotationMatrix);
    this.lookAtPosition.add(this.cameraWorldPosition);

    this.target.subVectors(this.reflectorWorldPosition, this.lookAtPosition);
    this.target.reflect(this.normal).negate();
    this.target.add(this.reflectorWorldPosition);

    this.virtualCamera.position.copy(this.view);
    this.virtualCamera.up.set(0, 1, 0).applyMatrix4(this.rotationMatrix).reflect(this.normal);
    this.virtualCamera.lookAt(this.target);
    this.virtualCamera.fov = camera.fov;
    this.virtualCamera.aspect = camera.aspect;
    this.virtualCamera.near = camera.near;
    this.virtualCamera.far = camera.far;
    this.virtualCamera.updateMatrixWorld();
    this.virtualCamera.projectionMatrix.copy(camera.projectionMatrix);

    // Texture projection matrix
    this.textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    this.textureMatrix.multiply(this.virtualCamera.projectionMatrix);
    this.textureMatrix.multiply(this.virtualCamera.matrixWorldInverse);

    // Oblique near-plane clipping so underwater geometry never bleeds into reflection
    this.clipPlane.setFromNormalAndCoplanarPoint(this.normal, this.reflectorWorldPosition);
    this.clipPlane.applyMatrix4(this.virtualCamera.matrixWorldInverse);
    this.clipVector.set(this.clipPlane.normal.x, this.clipPlane.normal.y, this.clipPlane.normal.z, this.clipPlane.constant);

    const pm = this.virtualCamera.projectionMatrix;
    this.q.x = (Math.sign(this.clipVector.x) + pm.elements[8]) / pm.elements[0];
    this.q.y = (Math.sign(this.clipVector.y) + pm.elements[9]) / pm.elements[5];
    this.q.z = -1.0;
    this.q.w = (1.0 + pm.elements[10]) / pm.elements[14];
    this.clipVector.multiplyScalar(2.0 / this.clipVector.dot(this.q));
    pm.elements[2] = this.clipVector.x;
    pm.elements[6] = this.clipVector.y;
    pm.elements[10] = this.clipVector.z + 1.0 - 0.002;
    pm.elements[14] = this.clipVector.w;

    // Render ONLY REFLECTION_LAYER (no water recursion, no snow/steam particles!)
    this.virtualCamera.layers.set(REFLECTION_LAYER);

    const prevTarget = renderer.getRenderTarget();
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    const prevXr = renderer.xr.enabled;
    const prevVisible = this.mesh.visible;

    this.mesh.visible = false;
    renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.renderTarget);
    renderer.clear();
    renderer.render(scene, this.virtualCamera);
    this.hasRenderedReflection = true;

    this.mesh.visible = prevVisible;
    renderer.xr.enabled = prevXr;
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    renderer.setRenderTarget(prevTarget);
  }

  public dispose(): void {
    this.renderTarget.dispose();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
