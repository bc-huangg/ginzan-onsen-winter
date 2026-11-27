import * as THREE from 'three';
import { REFLECTION_LAYER } from './RiverWaterShader';

/**
 * Dynamic Shirogane Waterfall Winter Cascade Shader:
 * - Curved 15.5m-tall snowy gorge cascade plunging into the north river basin (Three.js Z = -67.8)
 * - Dual-speed vertical FBM water ribbons + icy moonlight specular shimmer + plunge-pool mist feathering
 * - Respects Photo Mode timeScale freeze (driven cleanly by simTime)
 */
export class ShiroganeWaterfallSystem {
  public readonly mesh: THREE.Mesh;
  public readonly material: THREE.ShaderMaterial;
  public readonly uniforms: {
    uTime: { value: number };
    uMoonColor: { value: THREE.Color };
    uFogColor: { value: THREE.Color };
    uFogDensity: { value: number };
    uOpacity: { value: number };
  };

  constructor(position: [number, number, number] = [0, 6.2, -67.8], width = 4.2, height = 15.8) {
    this.uniforms = {
      uTime: { value: 0 },
      uMoonColor: { value: new THREE.Color('#a4c8f5') },
      uFogColor: { value: new THREE.Color('#132238') },
      uFogDensity: { value: 0.014 },
      uOpacity: { value: 0.92 },
    };

    const geo = new THREE.PlaneGeometry(width, height, 24, 48);
    // Curve waterfall gracefully outward at top spout and slightly concave at splash basin
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const vNorm = (y + height * 0.5) / height; // 0 = bottom plunge, 1 = top crest
      const archX = Math.cos((x / (width * 0.5)) * Math.PI * 0.42) * 0.55;
      const forwardPour = (1.0 - vNorm * vNorm) * 1.45;
      pos.setZ(i, archX + forwardPour);
    }
    geo.computeVertexNormals();

    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms as unknown as Record<string, THREE.IUniform>,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uMoonColor;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform float uOpacity;

        varying vec2 vUv;
        varying vec3 vWorldPos;

        float wfHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }

        float wfNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(wfHash(i), wfHash(i + vec2(1.0, 0.0)), f.x),
            mix(wfHash(i + vec2(0.0, 1.0)), wfHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        float wfFbm(vec2 p) {
          float s = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            s += a * wfNoise(p);
            p *= 2.08;
            a *= 0.5;
          }
          return s;
        }

        void main() {
          // Horizontal organic width mask (narrower at top cliff lip, fanning into splash veil below)
          float halfWidth = mix(0.48, 0.34, vUv.y);
          float edgeX = 1.0 - smoothstep(halfWidth - 0.14, halfWidth + 0.04, abs(vUv.x - 0.5));
          float topFade = smoothstep(1.0, 0.88, vUv.y);
          float botFade = smoothstep(0.0, 0.12, vUv.y);

          // Dual falling water ribbon streams
          vec2 uvFast = vec2(vUv.x * 8.5, vUv.y * 3.8 + uTime * 1.45);
          vec2 uvSlow = vec2(vUv.x * 16.0 + 3.1, vUv.y * 6.5 + uTime * 2.35);
          float streamA = wfFbm(uvFast);
          float streamB = wfFbm(uvSlow);
          float foamRibbons = smoothstep(0.32, 0.78, streamA * 0.65 + streamB * 0.45);

          // Plunge-pool foaming boil at bottom 22%
          float plungeFoam = smoothstep(0.28, 0.02, vUv.y) * (0.65 + 0.35 * streamB);

          vec3 waterBase = vec3(0.22, 0.36, 0.54) * uMoonColor;
          vec3 foamBright = vec3(0.86, 0.93, 1.0) * (0.85 + 0.35 * uMoonColor);
          vec3 col = mix(waterBase, foamBright, clamp(foamRibbons * 0.78 + plungeFoam * 0.65, 0.0, 1.0));

          float alpha = edgeX * topFade * botFade * (0.48 + 0.52 * foamRibbons + plungeFoam * 0.35) * uOpacity;
          if (alpha < 0.01) discard;

          float dist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
          col = mix(col, uFogColor, clamp(fogFactor * 0.82, 0.0, 0.90));

          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.96));
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.position.set(...position);
    this.mesh.name = 'ShiroganeWaterfallCascade';
    this.mesh.layers.enable(REFLECTION_LAYER);
  }

  public update(simTime: number, moonColor: string, fogColor: string, fogDensity: number): void {
    this.uniforms.uTime.value = simTime;
    this.uniforms.uMoonColor.value.set(moonColor);
    this.uniforms.uFogColor.value.set(fogColor);
    this.uniforms.uFogDensity.value = fogDensity;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
