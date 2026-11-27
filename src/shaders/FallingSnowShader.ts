import * as THREE from 'three';
import { MAX_SHADER_LAMPS } from './MaterialEnhancers';

/**
 * GPU-driven 3-Layer Depth Falling Snow System:
 * - Far fine snow veil, mid primary falling snow, near large soft bokeh flakes
 * - Toroidally wrapped around the active camera so snowfall seamlessly follows anywhere
 * - Reacts to wind strength, snowfall density, warm Ginzan gas-lamp proximity illumination,
 *   and cleanly freezes at 0x timeScale in Photo Mode.
 */
export class FallingSnowSystem {
  public readonly points: THREE.Points;
  private material: THREE.ShaderMaterial;
  private maxCount: number;

  constructor(maxCount = 16000) {
    this.maxCount = maxCount;
    const positions = new Float32Array(maxCount * 3);
    const params = new Float32Array(maxCount * 4); // x: size, y: speed, z: phase, w: layer/rand

    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < maxCount; i++) {
      positions[i * 3] = (rand() - 0.5) * 34.0;
      positions[i * 3 + 1] = rand() * 20.0;
      positions[i * 3 + 2] = (rand() - 0.5) * 38.0;

      const rLayer = rand();
      let size: number;
      let speed: number;
      if (rLayer < 0.52) {
        // Far/fine layer
        size = 0.032 + rand() * 0.025;
        speed = 0.65 + rand() * 0.45;
      } else if (rLayer < 0.88) {
        // Mid primary layer
        size = 0.055 + rand() * 0.038;
        speed = 0.95 + rand() * 0.55;
      } else {
        // Near soft bokeh snow flakes
        size = 0.11 + rand() * 0.08;
        speed = 1.15 + rand() * 0.55;
      }

      params[i * 4] = size;
      params[i * 4 + 1] = speed;
      params[i * 4 + 2] = rand() * Math.PI * 2.0;
      params[i * 4 + 3] = rand();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aParams', new THREE.BufferAttribute(params, 4));
    geo.setDrawRange(0, Math.round(maxCount * 0.6));

    const emptyLamps = Array.from({ length: MAX_SHADER_LAMPS }, () => new THREE.Vector3(0, -100, 0));

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uCameraPos: { value: new THREE.Vector3() },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 1.5) },
        uDensity: { value: 0.58 },
        uWind: { value: 0.45 },
        uAmbientColor: { value: new THREE.Color('#9ab6da') },
        uLanternColor: { value: new THREE.Color('#ffba66') },
        uLampWarmth: { value: 1.0 },
        uLampPositions: { value: emptyLamps },
        uLampCount: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aParams;
        uniform float uTime;
        uniform vec3 uCameraPos;
        uniform float uPixelRatio;
        uniform float uDensity;
        uniform float uWind;
        uniform vec3 uAmbientColor;
        uniform vec3 uLanternColor;
        uniform float uLampWarmth;
        uniform vec3 uLampPositions[${MAX_SHADER_LAMPS}];
        uniform int uLampCount;

        varying float vAlpha;
        varying vec3 vColor;
        varying float vSoftness;

        void main() {
          vec3 box = vec3(34.0, 20.0, 38.0);
          float size = aParams.x;
          float speed = aParams.y;
          float phase = aParams.z;
          float rnd = aParams.w;

          // Smooth wind-swept falling motion wrapped toroidally around active camera
          vec3 p = position;
          p.y -= uTime * speed * (0.85 + uWind * 0.45);
          p.x += sin(uTime * 0.65 + phase + p.y * 0.35) * (0.45 + uWind * 0.9) + uTime * uWind * 0.55;
          p.z += cos(uTime * 0.52 + phase * 1.3 + p.y * 0.25) * (0.45 + uWind * 0.7) + uTime * uWind * 0.35;

          vec3 rel = mod(p - uCameraPos + box * 0.5, box) - box * 0.5;
          vec3 worldPos = uCameraPos + rel;

          // Keep flakes above river water surface
          float waterFade = smoothstep(-1.45, -0.4, worldPos.y);

          vec4 mvPosition = viewMatrix * vec4(worldPos, 1.0);
          float dist = -mvPosition.z;

          // Soft near-lens fade and far-distance fade
          float nearFade = smoothstep(0.65, 2.2, dist);
          float farFade = smoothstep(28.0, 7.0, dist);
          float activeMask = step(rnd, clamp(uDensity, 0.0, 1.0));

          // Warm amber scattering when snowflakes pass near any of the closest 16 Ginzan gas lamps
          float warmBoost = 0.0;
          for (int i = 0; i < ${MAX_SHADER_LAMPS}; i++) {
            if (i >= uLampCount) break;
            float d2 = dot(worldPos - uLampPositions[i], worldPos - uLampPositions[i]);
            warmBoost += exp(-d2 * 0.068);
          }
          warmBoost = clamp(warmBoost * 1.15 * uLampWarmth, 0.0, 1.55);

          float ptSize = clamp((size * 365.0 * uPixelRatio) / max(dist, 0.5), 1.5, 36.0);
          float bokehFactor = smoothstep(10.0, 28.0, ptSize);
          vSoftness = mix(1.85, 2.55, bokehFactor);

          vColor = mix(uAmbientColor * 0.96, uLanternColor * 1.48, clamp(warmBoost, 0.0, 1.0));
          vAlpha = nearFade * farFade * waterFade * activeMask * mix(0.46, 0.34, bokehFactor) * (1.0 + 0.85 * min(warmBoost, 1.0));

          gl_PointSize = ptSize;
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        varying vec3 vColor;
        varying float vSoftness;

        void main() {
          if (vAlpha <= 0.005) discard;
          vec2 c = gl_PointCoord - 0.5;
          float r = length(c) * 2.0;
          if (r > 1.0) discard;
          // Photographic bokeh disk falloff (softer edge for near-camera flakes)
          float soft = pow(1.0 - r * r, vSoftness);
          gl_FragColor = vec4(vColor, soft * vAlpha);
        }
      `,
    });

    this.points = new THREE.Points(geo, this.material);
    this.points.name = 'LayeredSnowfall';
    this.points.frustumCulled = false;
  }

  public setLampPositions(positions: THREE.Vector3[], count?: number): void {
    const arr = this.material.uniforms.uLampPositions.value as THREE.Vector3[];
    const n = Math.min(count ?? positions.length, positions.length, MAX_SHADER_LAMPS);
    for (let i = 0; i < n; i++) {
      arr[i].copy(positions[i]);
    }
    this.material.uniforms.uLampCount.value = n;
  }

  public setParticleBudget(count: number): void {
    this.points.geometry.setDrawRange(0, Math.min(count, this.maxCount));
  }

  public update(
    simTime: number,
    cameraPos: THREE.Vector3,
    pixelRatio: number,
    density: number,
    wind: number,
    lanternColor: THREE.Color,
    lampWarmth: number
  ): void {
    this.material.uniforms.uTime.value = simTime;
    this.material.uniforms.uCameraPos.value.copy(cameraPos);
    this.material.uniforms.uPixelRatio.value = pixelRatio;
    this.material.uniforms.uDensity.value = density;
    this.material.uniforms.uWind.value = wind;
    this.material.uniforms.uLanternColor.value.copy(lanternColor);
    this.material.uniforms.uLampWarmth.value = lampWarmth;
  }

  public dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
