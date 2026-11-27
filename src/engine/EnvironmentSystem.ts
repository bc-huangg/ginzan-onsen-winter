import * as THREE from 'three';
import { type LightingPresetConfig } from '../config/lightingPresets';
import { REFLECTION_LAYER } from '../shaders/RiverWaterShader';

/**
 * Photorealistic Yamagata Winter Night Sky Dome + Exponential Atmospheric Fog Controller.
 * - Physically aligned cold winter moon (subtle lunar maria, limb darkening & dual ice-crystal corona)
 * - Dual-layer domain-warped winter snow clouds with moonlit silver lining & warm town-light bounce
 * - Blackbody-tinted twinkling starfield & subtle winter Milky Way band occluded naturally by clouds
 * - Renders on both default Layer 0 and REFLECTION_LAYER (1) so the river mirrors moon & night clouds.
 */
export class EnvironmentSystem {
  public readonly skyMesh: THREE.Mesh;
  public readonly fog: THREE.FogExp2;
  private readonly skyMat: THREE.ShaderMaterial;

  constructor(scene: THREE.Scene) {
    this.fog = new THREE.FogExp2('#132238', 0.014);
    scene.fog = this.fog;

    const geo = new THREE.SphereGeometry(150, 48, 28);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color('#071124') },
        uMid: { value: new THREE.Color('#122544') },
        uHorizon: { value: new THREE.Color('#233c61') },
        uFogColor: { value: new THREE.Color('#132238') },
        uMoonDir: { value: new THREE.Vector3(6.5, 25.0, -54.0).normalize() },
        uMoonColor: { value: new THREE.Color('#98bce8') },
        uLanternColor: { value: new THREE.Color('#ffad52') },
        uCloudGlow: { value: 0.42 },
        uMoonDiskVis: { value: 0.78 },
        uStarVis: { value: 0.26 },
        uMilkyWay: { value: 0.0 },
        uTownGlow: { value: 0.42 },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenith;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uFogColor;
        uniform vec3 uMoonDir;
        uniform vec3 uMoonColor;
        uniform vec3 uLanternColor;
        uniform float uCloudGlow;
        uniform float uMoonDiskVis;
        uniform float uStarVis;
        uniform float uMilkyWay;
        uniform float uTownGlow;
        uniform float uTime;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float noise2D(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        const mat2 ROT = mat2(0.80, 0.60, -0.60, 0.80);

        float fbm4(vec2 p) {
          float s = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            s += a * noise2D(p);
            p = ROT * p * 2.02 + vec2(17.1, 31.7);
            a *= 0.5;
          }
          return s;
        }

        vec3 starLayer(vec2 uv, float scale, float threshold, float time) {
          vec2 g = uv * scale;
          vec2 id = floor(g);
          vec2 f = fract(g) - 0.5;
          float rnd = hash21(id);
          if (rnd < threshold) return vec3(0.0);

          vec2 jitter = (vec2(hash21(id + 11.7), hash21(id + 29.3)) - 0.5) * 0.62;
          float d = length(f - jitter);
          float mag = pow((rnd - threshold) / (1.0 - threshold), 1.35);
          float core = smoothstep(0.145, 0.014, d);
          float glint = exp(-d * 18.0) * 0.45;

          // Subtle natural atmospheric scintillation (freezes cleanly when uTime stops)
          float phase = hash21(id + 71.9) * 6.2831;
          float twinkle = 0.84 + 0.16 * sin(time * (1.3 + 2.4 * hash21(id + 3.7)) + phase);

          // Blackbody star temperature tint: blue-white, crisp white, warm amber-gold
          float temp = hash21(id + 47.3);
          vec3 tint = temp < 0.35
            ? vec3(0.74, 0.86, 1.0)
            : (temp < 0.78 ? vec3(0.95, 0.97, 1.0) : vec3(1.0, 0.87, 0.72));

          return tint * (core + glint) * (0.35 + 1.05 * mag) * twinkle;
        }

        void main() {
          vec3 d = normalize(vWorldDir);
          vec3 moonDir = normalize(uMoonDir);
          float h = clamp(d.y, 0.0, 1.0);

          // 1. Multi-stop winter atmospheric gradient with subtle azimuth variation & seamless fog horizon
          vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.26, h));
          col = mix(col, uZenith, smoothstep(0.20, 0.84, h));
          float twilightHint = smoothstep(0.36, 0.02, h) * (0.5 + 0.5 * clamp(-d.z * 0.55 + d.x * 0.35, -1.0, 1.0));
          col += uHorizon * vec3(0.10, 0.14, 0.22) * twilightHint * (0.25 + 0.40 * uCloudGlow);

          float moonCos = dot(d, moonDir);
          float moonAngle = acos(clamp(moonCos, -1.0, 1.0));

          // 2. Soft feathered dual-layer winter clouds (no sharp cartoon cutout thresholds!)
          float cloudDensity = 0.0;
          float cloudEdge = 0.0;
          if (d.y > 0.005) {
            float elevInv = 1.0 / (d.y + 0.28);
            vec2 baseUv = d.xz * elevInv;

            // Low misty winter snow-stratus with gentle domain warp
            vec2 lowUv = baseUv * 0.95 + vec2(uTime * 0.0028, uTime * 0.0015);
            vec2 warp = vec2(fbm4(lowUv * 0.65 + 2.1), fbm4(lowUv * 0.65 + 8.4));
            float lowRaw = fbm4(lowUv + (warp - 0.5) * 0.85);
            // Wide soft photographic feathering prevents posterized edges
            float lowSoft = smoothstep(0.24, 0.86, lowRaw);

            // High wispy cirrus streaks drifting softly overhead
            vec2 highUv = (ROT * baseUv) * 1.85 + vec2(-uTime * 0.0014, uTime * 0.0020);
            float highRaw = fbm4(highUv + warp * 0.42);
            float highSoft = smoothstep(0.34, 0.88, highRaw) * 0.52;

            float horizFade = smoothstep(0.01, 0.22, d.y) * smoothstep(0.99, 0.32, d.y);
            float coverWeight = mix(0.22, 0.92, clamp(uCloudGlow, 0.0, 1.0));
            cloudDensity = clamp((lowSoft * 0.78 + highSoft * 0.45) * horizFade * coverWeight, 0.0, 0.92);
            cloudEdge = clamp((lowSoft * (1.0 - lowSoft * 0.55) * 1.45 + highSoft * 0.75) * horizFade, 0.0, 1.0);
          }

          float clearSky = 1.0 - smoothstep(0.15, 0.88, cloudDensity);

          // 3. Restrained winter Milky Way dust band + dual-scale blackbody starfield
          if (d.y > 0.04) {
            float horizonExtinction = smoothstep(0.06, 0.34, d.y);
            float moonGlareSuppress = 1.0 - smoothstep(0.26, 0.03, moonAngle) * uMoonDiskVis * 0.75;

            if (uMilkyWay > 0.01) {
              vec3 mwAxis = normalize(vec3(0.56, 0.38, -0.73));
              float bandDist = abs(dot(d, mwAxis));
              float bandCore = exp(-bandDist * bandDist * 26.0);
              vec2 mwUv = vec2(atan(d.x, -d.z) * 2.2, d.y * 5.2);
              float dust = fbm4(mwUv * 1.45 + 3.2);
              float rift = smoothstep(0.32, 0.74, fbm4(mwUv * 2.9 - 1.7));
              float mwVal = bandCore * (0.45 + 0.75 * dust) * (1.0 - 0.55 * rift);
              vec3 mwCol = mix(vec3(0.14, 0.21, 0.36), vec3(0.28, 0.34, 0.48), dust);
              col += mwCol * mwVal * uMilkyWay * horizonExtinction * clearSky * moonGlareSuppress * 0.52;
            }

            if (uStarVis > 0.01) {
              vec2 starProj = d.xz / (1.0 + d.y);
              vec3 stars =
                starLayer(starProj, 78.0, 0.989, uTime) * 1.05 +
                starLayer(starProj + vec2(3.1, 1.7), 152.0, 0.992, uTime) * 0.62;
              col += stars * uStarVis * horizonExtinction * clearSky * moonGlareSuppress;
            }
          }

          // 4. Physically aligned cold winter moon with subtle lunar maria, limb darkening & dual corona
          if (d.y > -0.02) {
            float moonRadius = 0.0255; // ~1.46 deg photographic natural winter moon
            float disk = 1.0 - smoothstep(moonRadius * 0.86, moonRadius * 1.08, moonAngle);
            float diskVis = uMoonDiskVis * mix(0.28, 1.0, clearSky);

            if (disk > 0.001 && diskVis > 0.001) {
              vec3 upRef = abs(moonDir.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
              vec3 mRight = normalize(cross(upRef, moonDir));
              vec3 mUp = cross(moonDir, mRight);
              vec2 mUv = vec2(dot(d, mRight), dot(d, mUp)) / moonRadius;
              float r2 = clamp(dot(mUv, mUv), 0.0, 1.0);
              float limb = mix(0.76, 1.0, sqrt(max(0.0, 1.0 - r2 * 0.85)));
              float maria = 0.82 + 0.18 * fbm4(mUv * 2.5 + vec2(1.4, -0.8));
              vec3 moonSurf = mix(uMoonColor, vec3(0.98, 0.99, 1.0), 0.68) * limb * maria * 2.35;
              col = mix(col, moonSurf, disk * diskVis);
            }

            // Inner tight silver-blue lunar glow + wide misty winter ice-crystal corona
            float innerCorona = exp(-moonAngle * 15.0) * 0.44 * (0.35 + 0.65 * uMoonDiskVis);
            float outerHalo = exp(-moonAngle * 3.6) * (0.12 + 0.14 * uCloudGlow);
            vec3 coronaTint = mix(uMoonColor, vec3(0.86, 0.93, 1.0), 0.48);
            col += coronaTint * (innerCorona + outerHalo) * smoothstep(-0.02, 0.12, d.y);
          }

          // 5. Soft misty winter clouds + moonlit silver-lining + diffuse warm valley atmospheric scatter
          if (cloudDensity > 0.001 || cloudEdge > 0.001) {
            float silverPhase = pow(max(0.0, moonCos), 4.0) * 0.65 + pow(max(0.0, moonCos), 20.0) * 0.50;
            // Keep cloud tint luminous slate-blue (never darker cutout patches!)
            vec3 cloudGlowCol = mix(uMid * 1.12, uHorizon * 1.32, clamp(uCloudGlow, 0.0, 1.0));
            vec3 silverLining = mix(uMoonColor, vec3(0.92, 0.96, 1.0), 0.45) * silverPhase * cloudEdge * (0.42 + 0.58 * uMoonDiskVis);
            col = mix(col, cloudGlowCol, cloudDensity * 0.36);
            col += silverLining * 0.42;
          }

          // Smooth diffuse warm-amber valley light-pollution scatter hugging the low misty horizon (no hard cloud patches)
          float valleyAxis = 0.55 + 0.45 * smoothstep(0.92, 0.15, abs(d.x));
          float lowMistBand = exp(-max(0.0, h) * 6.8) * smoothstep(-0.02, 0.06, d.y);
          vec3 townScatter = uLanternColor * vec3(0.80, 0.62, 0.44) * uTownGlow * valleyAxis * lowMistBand * (0.10 + 0.18 * cloudDensity);
          col += townScatter;

          // 6. Seamless horizon convergence to exponential fog color (zero ridge-to-sky seam)
          float horizonFog = 1.0 - smoothstep(-0.04, 0.10, d.y);
          col = mix(col, uFogColor * 1.06, horizonFog * 0.85);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.skyMesh = new THREE.Mesh(geo, this.skyMat);
    this.skyMesh.name = 'WinterNightSkyDome';
    this.skyMesh.layers.enable(REFLECTION_LAYER);
    this.skyMesh.frustumCulled = false;
    scene.add(this.skyMesh);
  }

  public applyPreset(preset: LightingPresetConfig, fogMultiplier: number): void {
    this.skyMat.uniforms.uZenith.value.set(preset.skyZenith);
    this.skyMat.uniforms.uMid.value.set(preset.skyMid);
    this.skyMat.uniforms.uHorizon.value.set(preset.skyHorizon);
    this.skyMat.uniforms.uFogColor.value.set(preset.fogColor);
    this.skyMat.uniforms.uMoonDir.value.set(...preset.moonPosition).normalize();
    this.skyMat.uniforms.uMoonColor.value.set(preset.moonColor);
    this.skyMat.uniforms.uLanternColor.value.set(preset.lanternColor);
    this.skyMat.uniforms.uCloudGlow.value = preset.skyCloudGlow;
    this.skyMat.uniforms.uMoonDiskVis.value = preset.moonDiskVisibility;
    this.skyMat.uniforms.uStarVis.value = preset.starVisibility;
    this.skyMat.uniforms.uMilkyWay.value = preset.milkyWayStrength;
    this.skyMat.uniforms.uTownGlow.value = preset.townGlowStrength;
    this.fog.color.set(preset.fogColor);
    this.fog.density = preset.fogDensity * fogMultiplier;
  }

  public update(simTime: number, cameraPos: THREE.Vector3): void {
    this.skyMat.uniforms.uTime.value = simTime;
    this.skyMesh.position.copy(cameraPos);
  }

  public dispose(): void {
    this.skyMesh.geometry.dispose();
    this.skyMat.dispose();
  }
}
