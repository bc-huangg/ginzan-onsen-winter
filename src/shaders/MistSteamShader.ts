import * as THREE from 'three';

export interface SteamEmitterSpec {
  position: [number, number, number];
  radius: number;
  rate: number;
}

/**
 * Volumetric Billowy Onsen Steam & Low-Lying Winter River Mist:
 * - Soft FBM procedural cloud puffs drifting upward from hot-spring vents & Ginzan River surface
 * - Smooth lifetime, radial & camera-proximity fade so zero harsh polygon edges appear
 * - Warmly tinted by nearby lantern glow; freezes smoothly at 0x in Photo Mode
 */
export class MistSteamSystem {
  public readonly points: THREE.Points;
  private material: THREE.ShaderMaterial;
  private maxCount: number;

  constructor(emitters: SteamEmitterSpec[], maxCount = 260) {
    this.maxCount = maxCount;
    const origins = new Float32Array(maxCount * 3);
    const params = new Float32Array(maxCount * 4); // x: phase, y: riseSpeed, z: size, w: driftAngle
    const flags = new Float32Array(maxCount); // 1.0 = Shirogane waterfall mist, 0.0 = warm river/onsen steam

    let seed = 4209;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const safeEmitters =
      emitters.length > 0 ? emitters : [{ position: [0, -1.2, 0] as [number, number, number], radius: 2.5, rate: 1.0 }];

    for (let i = 0; i < maxCount; i++) {
      const em = safeEmitters[i % safeEmitters.length];
      const isWaterfall = em.position[2] < -56.0;
      const ang = rand() * Math.PI * 2.0;
      const rad = Math.sqrt(rand()) * em.radius;
      origins[i * 3] = em.position[0] + Math.cos(ang) * rad;
      origins[i * 3 + 1] = em.position[1] + rand() * (isWaterfall ? 1.1 : 0.45);
      origins[i * 3 + 2] = em.position[2] + Math.sin(ang) * rad;

      params[i * 4] = rand();
      params[i * 4 + 1] = (0.28 + rand() * 0.24) * em.rate;
      params[i * 4 + 2] = (isWaterfall ? 4.2 : 2.9) + rand() * (isWaterfall ? 4.4 : 3.5);
      params[i * 4 + 3] = rand() * Math.PI * 2.0;
      flags[i] = isWaterfall ? 1.0 : 0.0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(origins, 3));
    geo.setAttribute('aParams', new THREE.BufferAttribute(params, 4));
    geo.setAttribute('aIsWaterfall', new THREE.BufferAttribute(flags, 1));
    geo.setDrawRange(0, maxCount);

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0.72 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 1.5) },
        uCoolColor: { value: new THREE.Color('#7ca0cf') },
        uWarmColor: { value: new THREE.Color('#ffc480') },
        uWarmth: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aParams;
        attribute float aIsWaterfall;
        uniform float uTime;
        uniform float uIntensity;
        uniform float uPixelRatio;

        varying float vLife;
        varying float vSeed;
        varying float vCamFade;
        varying float vIsWaterfall;

        void main() {
          float life = fract(aParams.x + uTime * aParams.y * 0.12);
          vLife = life;
          vSeed = aParams.w;
          vIsWaterfall = aIsWaterfall;

          vec3 pos = position;
          pos.y += life * mix(4.2, 6.2, aIsWaterfall);
          pos.x += sin(uTime * 0.28 + aParams.w + life * 2.4) * (0.45 + life * mix(0.95, 1.65, aIsWaterfall));
          pos.z += cos(uTime * 0.22 + aParams.w * 1.4) * (0.35 + life * 0.75) + life * mix(0.55, 1.85, aIsWaterfall);

          vec4 mv = viewMatrix * vec4(pos, 1.0);
          float dist = -mv.z;
          float farStart = mix(54.0, 96.0, aIsWaterfall);
          vCamFade = smoothstep(1.2, 4.2, dist) * smoothstep(farStart, 18.0, dist);

          float grow = mix(0.58, 1.68, life);
          float maxPt = mix(205.0, 260.0, aIsWaterfall);
          gl_PointSize = clamp((aParams.z * grow * 165.0 * uPixelRatio) / max(dist, 1.0), 8.0, maxPt);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uIntensity;
        uniform vec3 uCoolColor;
        uniform vec3 uWarmColor;
        uniform float uWarmth;

        varying float vLife;
        varying float vSeed;
        varying float vCamFade;
        varying float vIsWaterfall;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float r = length(uv) * 2.0;
          if (r > 1.0) discard;

          float ca = cos(vSeed + vLife * 0.8);
          float sa = sin(vSeed + vLife * 0.8);
          vec2 ruv = mat2(ca, -sa, sa, ca) * uv * mix(3.2, 2.1, vIsWaterfall) + vec2(vSeed, vLife * 1.4);
          float cloud = noise(ruv) * 0.68 + noise(ruv * 2.1) * 0.32;
          cloud = smoothstep(0.18, 0.86, cloud);

          float radial = pow(1.0 - r * r, mix(2.5, 3.0, vIsWaterfall));
          float lifeFade = smoothstep(0.0, 0.24, vLife) * smoothstep(1.0, 0.26, vLife);
          float baseOpacity = mix(0.22, 0.26, vIsWaterfall);
          float alpha = radial * cloud * lifeFade * vCamFade * uIntensity * baseOpacity;
          if (alpha < 0.002) discard;

          // Warm-lit onsen vapor along the street vs crisp icy silver mist billowing from Shirogane Waterfall
          vec3 streetVapor = mix(uCoolColor * 0.92, uWarmColor * (0.58 + 0.22 * uWarmth), 0.42 * (1.0 - vLife * 0.65));
          vec3 waterfallSpray = mix(uCoolColor * 1.15, vec3(0.86, 0.93, 1.0), 0.52);
          vec3 col = mix(streetVapor, waterfallSpray, vIsWaterfall);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    this.points = new THREE.Points(geo, this.material);
    this.points.name = 'OnsenMistSteam';
    this.points.frustumCulled = false;
  }

  public setParticleBudget(count: number): void {
    this.points.geometry.setDrawRange(0, Math.min(count, this.maxCount));
  }

  public update(simTime: number, intensity: number, pixelRatio: number, lanternColor: THREE.Color, warmth: number): void {
    this.material.uniforms.uTime.value = simTime;
    this.material.uniforms.uIntensity.value = intensity;
    this.material.uniforms.uPixelRatio.value = pixelRatio;
    this.material.uniforms.uWarmColor.value.copy(lanternColor);
    this.material.uniforms.uWarmth.value = warmth;
  }

  public dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
