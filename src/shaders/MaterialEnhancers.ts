import * as THREE from 'three';

export interface SharedMaterialUniforms {
  uTime: { value: number };
  uWind: { value: number };
  uLampPositions: { value: THREE.Vector3[] };
  uLampCount: { value: number };
  uLampColor: { value: THREE.Color };
  uLampWarmth: { value: number };
  uSnowShadowTint: { value: THREE.Color };
  uWetness: { value: number };
}

export const MAX_SHADER_LAMPS = 16;

export function createSharedMaterialUniforms(): SharedMaterialUniforms {
  const positions = Array.from({ length: MAX_SHADER_LAMPS }, () => new THREE.Vector3(0, -100, 0));
  return {
    uTime: { value: 0.0 },
    uWind: { value: 0.45 },
    uLampPositions: { value: positions },
    uLampCount: { value: 0 },
    uLampColor: { value: new THREE.Color('#ffad52') },
    uLampWarmth: { value: 1.0 },
    uSnowShadowTint: { value: new THREE.Color('#2a4570') },
    uWetness: { value: 0.85 },
  };
}

/**
 * Enhances Poly Haven snow PBR with:
 * - View-dependent micro-crystal snow sparkle glints under gas lamps & moonlight
 * - Subtle cold-blue subsurface/shadow scatter so snow never reads like flat gray plastic
 */
export function enhanceSnowMaterial(
  mat: THREE.MeshStandardMaterial,
  shared: SharedMaterialUniforms
): void {
  mat.roughness = 0.84;
  mat.metalness = 0.0;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSnowShadowTint = shared.uSnowShadowTint;
    shader.uniforms.uLampColor = shared.uLampColor;
    shader.uniforms.uLampWarmth = shared.uLampWarmth;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSnowWorldPos;\nvarying vec3 vSnowWorldNormal;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vSnowWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vSnowWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform vec3 uSnowShadowTint;
         uniform vec3 uLampColor;
         uniform float uLampWarmth;
         varying vec3 vSnowWorldPos;
         varying vec3 vSnowWorldNormal;

          float snowHash(vec3 p) {
            p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
            p *= 17.0;
            return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
          }
          float snowHash2(vec2 p) {
            p = fract(p * vec2(127.1, 311.7));
            p += dot(p, p + 34.5);
            return fract(p.x * p.y);
          }
          float snowNoise2(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(snowHash2(i), snowHash2(i + vec2(1.0, 0.0)), f.x),
              mix(snowHash2(i + vec2(0.0, 1.0)), snowHash2(i + vec2(1.0, 1.0)), f.x),
              f.y
            );
          }
          float snowDriftFbm(vec2 p) {
            return snowNoise2(p) * 0.56 + snowNoise2(p * 2.13 + vec2(4.1, -2.7)) * 0.29 + snowNoise2(p * 4.4 - vec2(1.8, 3.3)) * 0.15;
          }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         // Break up repeating UV tiling blocks on broad roofs & valley slopes with continuous world-space snowdrifts
         float driftMacro = snowDriftFbm(vSnowWorldPos.xz * 0.22);
         float driftFine = snowNoise2(vSnowWorldPos.xz * 1.45 + vec2(2.3, -1.7));
         float upMask = smoothstep(0.25, 0.85, vSnowWorldNormal.y);
         diffuseColor.rgb *= mix(1.0, 0.93 + driftMacro * 0.12 + (driftFine - 0.5) * 0.04, upMask);
         roughnessFactor = clamp(mix(roughnessFactor, 0.78 + driftMacro * 0.16, 0.65 * upMask), 0.70, 0.96);`
      )
      .replace(
        '#include <dithering_fragment>',
        `
         // Cold blue winter shadow fill (subsurface scattering feel in deep winter snow)
         float lum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
         float shadowMask = smoothstep(0.48, 0.04, lum);
         gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb + uSnowShadowTint * 0.22, shadowMask * 0.62);

         // Micro-crystal snow sparkle visible near viewer under oblique warm/moon light
         vec3 Vdir = normalize(cameraPosition - vSnowWorldPos);
         float viewDist = length(cameraPosition - vSnowWorldPos);
         float nearFade = smoothstep(26.0, 2.0, viewDist);
         vec3 cell = floor(vSnowWorldPos * 38.0 + Vdir * 3.5);
         float h1 = snowHash(cell);
         float h2 = snowHash(cell + vec3(7.1, 13.3, 5.7));
         float glint = smoothstep(0.992, 0.9995, h1) * smoothstep(0.55, 0.98, h2) * nearFade;
         float upFacing = smoothstep(0.15, 0.85, vSnowWorldNormal.y);
         vec3 sparkleCol = mix(vec3(0.82, 0.92, 1.0), uLampColor * 1.15, 0.45 * clamp(uLampWarmth, 0.0, 1.5));
         gl_FragColor.rgb += sparkleCol * glint * upFacing * 1.45;

         #include <dithering_fragment>
        `
      );
  };
  mat.customProgramCacheKey = () => 'ginzan-snow-v2';
}

/**
 * Enhances wet cobblestone walkways with:
 * - World-space melted-snow puddle masks along the central footpath (|x| in [3.1, 6.2])
 * - Physically darkened wet stone albedo + ultra-low puddle roughness (0.05-0.12)
 * - True localized scene specular streak reflections from actual Ginzan gas lamps & ryokan windows!
 */
export function enhanceWetStoneMaterial(
  mat: THREE.MeshStandardMaterial,
  shared: SharedMaterialUniforms
): void {
  mat.roughness = 0.72;
  mat.metalness = 0.04;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uLampPositions = shared.uLampPositions;
    shader.uniforms.uLampCount = shared.uLampCount;
    shader.uniforms.uLampColor = shared.uLampColor;
    shader.uniforms.uLampWarmth = shared.uLampWarmth;
    shader.uniforms.uWetness = shared.uWetness;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWetWorldPos;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vWetWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform vec3 uLampPositions[${MAX_SHADER_LAMPS}];
         uniform int uLampCount;
         uniform vec3 uLampColor;
         uniform float uLampWarmth;
         uniform float uWetness;
         varying vec3 vWetWorldPos;

         float wetHash(vec2 p) {
           p = fract(p * vec2(127.1, 311.7));
           p += dot(p, p + 34.5);
           return fract(p.x * p.y);
         }
         float wetNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           f = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(wetHash(i), wetHash(i + vec2(1.0, 0.0)), f.x),
             mix(wetHash(i + vec2(0.0, 1.0)), wetHash(i + vec2(1.0, 1.0)), f.x),
             f.y
           );
         }
         float puddleFbm(vec2 p) {
           return wetNoise(p) * 0.55 + wetNoise(p * 2.15 + 3.7) * 0.30 + wetNoise(p * 4.5 - 1.9) * 0.15;
         }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         float absX = abs(vWetWorldPos.x);
         float pathCenterMask = smoothstep(2.85, 3.55, absX) * smoothstep(6.65, 5.75, absX);
         float pNoise = puddleFbm(vWetWorldPos.xz * 0.42);
         float puddleMask = smoothstep(0.40, 0.70, pNoise) * pathCenterMask * uWetness;
         float dampMask = smoothstep(0.20, 0.64, pNoise) * pathCenterMask * uWetness;

         // Feathered snow-dust edge transition along river rail curb & building foundation snowbanks (P1-4)
         float edgeNoise = puddleFbm(vWetWorldPos.xz * 1.15 + vec2(5.2, -3.1));
         float curbSnow = smoothstep(3.52, 2.76, absX + (edgeNoise - 0.5) * 0.48);
         float wallSnow = smoothstep(5.68, 6.65, absX + (edgeNoise - 0.5) * 0.55);
         float snowFeather = clamp(max(curbSnow, wallSnow), 0.0, 1.0) * (1.0 - puddleMask * 0.75);

         // Physically darken wet stone pores, drop puddle roughness, and softly dust snow edges
         diffuseColor.rgb *= mix(1.0, 0.54, clamp(dampMask * 0.65 + puddleMask * 0.35, 0.0, 1.0));
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.87, 0.94), snowFeather * 0.68);
         roughnessFactor = mix(roughnessFactor, 0.07, puddleMask);
         roughnessFactor = mix(roughnessFactor, 0.24, dampMask * (1.0 - puddleMask));
         roughnessFactor = mix(roughnessFactor, 0.86, snowFeather * 0.75);`
      )
      .replace(
        '#include <dithering_fragment>',
        `
         // Localized warm lantern & window streak reflections in wet stone puddles!
         vec3 Vwet = normalize(cameraPosition - vWetWorldPos);
         vec3 Nwet = normalize(vec3(
           (wetNoise(vWetWorldPos.xz * 3.2) - 0.5) * 0.08,
           1.0,
           (wetNoise(vWetWorldPos.xz * 3.2 + 9.4) - 0.5) * 0.08
         ));
         float wetFresnel = 0.04 + 0.96 * pow(1.0 - max(dot(Nwet, Vwet), 0.0), 4.2);
         float absXw = abs(vWetWorldPos.x);
         float pathM = smoothstep(2.85, 3.55, absXw) * smoothstep(6.65, 5.75, absXw);
         float pVal = smoothstep(0.36, 0.72, puddleFbm(vWetWorldPos.xz * 0.42)) * pathM * uWetness;

         vec3 localRefl = vec3(0.0);
         for (int i = 0; i < ${MAX_SHADER_LAMPS}; i++) {
           if (i >= uLampCount) break;
           vec3 toLamp = uLampPositions[i] - vWetWorldPos;
           float d2 = dot(toLamp, toLamp);
           vec3 Ldir = normalize(toLamp);
           vec3 H = normalize(Ldir + Vwet);
           // Elongated anisotropic wet-pavement reflection streak
           float specSharp = pow(max(dot(Nwet, H), 0.0), mix(18.0, 96.0, pVal));
           float atten = 1.0 / (1.0 + d2 * 0.032);
           localRefl += uLampColor * specSharp * atten * (0.45 + 1.15 * pVal);
         }
         // Soft warm facade window bounce reflection along the ryokan side of wet walkway
         float wallProx = smoothstep(2.9, 6.2, absXw);
         localRefl += uLampColor * vec3(1.0, 0.85, 0.65) * wallProx * wetFresnel * pVal * 0.22;

         gl_FragColor.rgb += localRefl * wetFresnel * uLampWarmth;

         #include <dithering_fragment>
        `
      );
  };
  mat.customProgramCacheKey = () => 'ginzan-wetstone-v1';
}

/**
 * Binds verified Linear Cycles UV1 AO Lightmap (glTF TEXCOORD_1, LinearSRGBColorSpace, flipY=false)
 * onto per-hero cloned material wrappers (sharing 100% of KTX2 GPU textures without mutating the
 * global SharedMaterialLibrary used by other buildings!). Preserves Snow shader hook automatically.
 */
export function applyUv1Lightmap(
  root: THREE.Object3D,
  lightMapTex: THREE.Texture,
  intensity: number,
  _sharedUniforms?: SharedMaterialUniforms
): THREE.MeshStandardMaterial[] {
  lightMapTex.channel = 1;
  lightMapTex.flipY = false;
  lightMapTex.colorSpace = THREE.LinearSRGBColorSpace;
  lightMapTex.needsUpdate = true;

  const clonedPerMat = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  const updated: THREE.MeshStandardMaterial[] = [];

  const bindOne = (orig: THREE.Material): THREE.Material => {
    if (!(orig instanceof THREE.MeshStandardMaterial)) return orig;
    const n = orig.name.toLowerCase();
    // Skip self-illuminated windows/lanterns, dark glass, signage, clear icicles & broad snow surfaces
    // (keeping snow on crisp Poly Haven micro-AO + N8AO eliminates low-res UV1 texel blocks on aerial roofs!)
    if (
      n.includes('shoji') ||
      n.includes('stained') ||
      n.includes('gas') ||
      n.includes('chochin') ||
      n.includes('icicle') ||
      n.includes('windowdark') ||
      n.includes('kanban') ||
      n.includes('noren') ||
      n.includes('snow')
    ) {
      return orig;
    }
    let cloned = clonedPerMat.get(orig);
    if (!cloned) {
      cloned = orig.clone(); // Shallow clone: shares 100% of GPU textures, zero extra VRAM!
      cloned.aoMap = lightMapTex;
      cloned.aoMapIntensity = intensity;
      cloned.needsUpdate = true;
      clonedPerMat.set(orig, cloned);
      updated.push(cloned);
    }
    return cloned;
  };

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (!obj.geometry.getAttribute('uv1')) return;
    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map(bindOne);
    } else if (obj.material) {
      obj.material = bindOne(obj.material);
    }
  });
  return updated;
}

/**
 * Restrained GPU vertex-shader winter breeze sway for shared Noren curtains & hanging Chochin lanterns:
 * - Zero extra Draw Calls or meshes; freezes cleanly when Photo Mode sets timeScale = 0 (uTime stops).
 * - 'noren': pins top rod edge (uv.y == 1) and ripples bottom hem gently (2-4cm).
 * - 'chochin': subtle per-lantern phase-shifted pendulum sway (±1.4cm) reacting to uWind.
 */
export function enhanceWindSwayMaterial(
  mat: THREE.MeshStandardMaterial,
  shared: SharedMaterialUniforms,
  mode: 'noren' | 'chochin'
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uWind = shared.uWind;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWind;')
      .replace(
        '#include <begin_vertex>',
        mode === 'noren'
          ? `#include <begin_vertex>
             vec3 norenWp = (modelMatrix * vec4(transformed, 1.0)).xyz;
             vec3 norenInvScale = 1.0 / max(vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz)), vec3(1e-4));
             float norenPin = pow(clamp(1.0 - uv.y, 0.0, 1.0), 1.45);
             float windAmp = (0.018 + 0.024 * clamp(uWind, 0.0, 1.5)) * norenPin;
             float wave = sin(uTime * 2.15 + norenWp.z * 1.4 + norenWp.x * 0.9) * 0.68
                        + cos(uTime * 3.6 - norenWp.z * 2.3) * 0.32;
             transformed.x += wave * windAmp * norenInvScale.x;
             transformed.z += sin(uTime * 1.65 + norenWp.z * 1.1) * windAmp * 0.35 * norenInvScale.z;`
          : `#include <begin_vertex>
             vec3 choWp = (modelMatrix * vec4(transformed, 1.0)).xyz;
             vec3 choInvScale = 1.0 / max(vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz)), vec3(1e-4));
             // Smooth continuous world phase + inverse node scale prevents tearing on Meshopt-quantized multi-lantern meshes
             float phase = choWp.x * 0.65 + choWp.z * 0.45;
             float swayAmp = 0.010 + 0.014 * clamp(uWind, 0.0, 1.5);
             transformed.x += sin(uTime * 1.55 + phase) * swayAmp * choInvScale.x;
             transformed.z += cos(uTime * 1.25 + phase * 1.3) * swayAmp * 0.75 * choInvScale.z;`
      );
  };
  mat.customProgramCacheKey = () => `ginzan-wind-${mode}-v2`;
}

/**
 * Enhances Shoji paper windows with restrained photorealistic interior depth (zero extra textures/DC):
 * - Subtle handmade washi paper fiber micro-variation
 * - Vertical indoor lighting gradient (warmer tatami/table lamp lower half, softer upper ceiling)
 * - Per-bay subtle warm Kelvin drift & restrained static fusuma/silhouette cues (no people, no flicker)
 */
export function enhanceShojiMaterial(
  mat: THREE.MeshStandardMaterial,
  shared: SharedMaterialUniforms
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uLampWarmth = shared.uLampWarmth;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vShojiWp;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vShojiWp = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uLampWarmth;
         varying vec3 vShojiWp;

         float shojiHash(vec2 p) {
           p = fract(p * vec2(127.1, 311.7));
           p += dot(p, p + 34.5);
           return fract(p.x * p.y);
         }
         float shojiNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           f = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(shojiHash(i), shojiHash(i + vec2(1.0, 0.0)), f.x),
             mix(shojiHash(i + vec2(0.0, 1.0)), shojiHash(i + vec2(1.0, 1.0)), f.x),
             f.y
           );
         }`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         // Per-room bay coordinate & restrained warm temperature drift
         vec2 bayId = vec2(floor(vShojiWp.z * 0.28 + step(0.0, vShojiWp.x) * 19.0), floor(vShojiWp.y * 0.34));
         float baySeed = shojiHash(bayId);
         float roomY = fract(vShojiWp.y * 0.34);
         float roomZ = fract(vShojiWp.z * 0.28);

         // Vertical indoor light falloff: warmer glow from floor-level lamp/tatami, gentler ceiling dim
         float vGrad = mix(0.84, 1.08, smoothstep(0.0, 0.28, roomY)) * mix(1.0, 0.80, smoothstep(0.62, 0.98, roomY));
         // Subtle handmade washi paper fiber texture
         float fiber = shojiNoise(vec2(vShojiWp.z * 11.5, vShojiWp.y * 19.0)) * 0.62
                     + shojiNoise(vec2(vShojiWp.z * 28.0 + 3.1, vShojiWp.y * 7.5)) * 0.38;
         float washiMod = 0.94 + fiber * 0.11;

         // Restrained static interior cues on ~45% of bays (soft fusuma horizontal rail + low screen/bonsai shadow)
         float hasCue = step(0.54, baySeed);
         float railBand = exp(-pow((roomY - 0.56) * 18.0, 2.0)) * 0.10;
         float lowObject = smoothstep(0.46, 0.12, roomY) * smoothstep(0.38, 0.10, abs(roomZ - (0.28 + baySeed * 0.44))) * 0.13;
         float interiorShadow = 1.0 - hasCue * (railBand + lowObject);

         vec3 bayTint = mix(vec3(0.95, 0.90, 0.83), vec3(1.06, 0.99, 0.91), baySeed);
         totalEmissiveRadiance *= bayTint * vGrad * washiMod * interiorShadow;`
      );
  };
  mat.customProgramCacheKey = () => 'ginzan-shoji-washi-v1';
}

/**
 * Enhances the Warashi-yu stone footbath hot-spring water with smooth analytic FBM wave normals
 * (no coarse vertex sine grid!), clear dark mineral stone depth, and warm lantern Fresnel reflections.
 */
export function enhanceHotSpringWaterMaterial(
  mat: THREE.MeshStandardMaterial,
  shared: SharedMaterialUniforms
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uLampColor = shared.uLampColor;
    shader.uniforms.uLampWarmth = shared.uLampWarmth;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHotWp;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vHotWp = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;
         uniform vec3 uLampColor;
         uniform float uLampWarmth;
         varying vec3 vHotWp;

         float hotHash(vec2 p) {
           p = fract(p * vec2(127.1, 311.7));
           p += dot(p, p + 34.5);
           return fract(p.x * p.y);
         }
         float hotNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           f = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(hotHash(i), hotHash(i + vec2(1.0, 0.0)), f.x),
             mix(hotHash(i + vec2(0.0, 1.0)), hotHash(i + vec2(1.0, 1.0)), f.x),
             f.y
           );
         }
         float hotWaterH(vec2 p, float t) {
           float a = hotNoise(p * 2.6 + vec2(t * 0.24, -t * 0.36));
           float b = hotNoise(p * 5.8 + vec2(-t * 0.38, t * 0.29) + vec2(4.2, 1.9));
           float c = hotNoise(p * 11.4 + vec2(t * 0.52, t * 0.44) - vec2(2.7, 5.1));
           return a * 0.52 + b * 0.32 + c * 0.16;
         }`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
         {
           float hwEps = 0.045;
           float hC = hotWaterH(vHotWp.xz, uTime);
           float hX = hotWaterH(vHotWp.xz + vec2(hwEps, 0.0), uTime);
           float hZ = hotWaterH(vHotWp.xz + vec2(0.0, hwEps), uTime);
           vec3 worldWaveN = normalize(vec3((hC - hX) * 0.55, 1.0, (hC - hZ) * 0.55));
           vec3 viewWaveN = normalize((viewMatrix * vec4(worldWaveN, 0.0)).xyz);
           normal = normalize(mix(normal, viewWaveN, 0.72));
         }`
      )
      .replace(
        '#include <dithering_fragment>',
        `
         // Clear dark-mineral hot spring depth + subtle trough edge AO + organic lantern Fresnel reflection
         vec3 hwV = normalize(cameraPosition - vHotWp);
         float hwWave = hotWaterH(vHotWp.xz, uTime);
         vec3 hwN = normalize(vec3((hwWave - 0.5) * 0.16, 1.0, (hotWaterH(vHotWp.xz + vec2(0.08, 0.08), uTime) - 0.5) * 0.16));
         float hwFresnel = 0.06 + 0.94 * pow(1.0 - max(dot(hwN, hwV), 0.0), 3.6);
         float edgeX = smoothstep(0.62, 0.16, abs(vHotWp.x + 6.02));
         float edgeZ = smoothstep(1.58, 0.55, abs(vHotWp.z - 10.2));
         float basinDepth = 0.58 + 0.42 * edgeX * edgeZ;
         gl_FragColor.rgb *= basinDepth;
         gl_FragColor.rgb += uLampColor * (0.045 + 0.24 * hwFresnel * smoothstep(0.32, 0.82, hwWave)) * clamp(uLampWarmth, 0.3, 1.5);
         #include <dithering_fragment>
        `
      );
  };
  mat.customProgramCacheKey = () => 'ginzan-hotspring-water-v3';
}
