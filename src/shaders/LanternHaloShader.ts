import * as THREE from 'three';

/**
 * Spatial Depth-Tested Volumetric Winter-Air Scattering Halos around Gas Lamps:
 * Uses true 3D translucent soft volumetric spheres with depthTest=true so roof eaves,
 * timber pillars, and bridge railings physically occlude the halo instead of 2D bleed-through.
 */
export class LanternHaloSystem {
  public readonly group = new THREE.Group();
  private material: THREE.ShaderMaterial;
  private meshes: THREE.Mesh[] = [];

  constructor() {
    this.group.name = 'LanternVolumetricHalos';
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: true,
      depthWrite: false,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: new THREE.Color('#ffad52') },
        uOpacity: { value: 0.42 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormalView;
        varying vec3 vViewDir;

        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec3 vNormalView;
        varying vec3 vViewDir;

        void main() {
          // BackSide sphere: tight jewel-like localized Mie scattering around gas lamp head
          float alignment = clamp(dot(-normalize(vNormalView), normalize(vViewDir)), 0.0, 1.0);
          float core = pow(alignment, 10.0) * 0.55;
          float aura = pow(alignment, 4.2) * 0.24;
          float alpha = (core + aura) * uOpacity;
          if (alpha < 0.002) discard;
          gl_FragColor = vec4(uColor * (0.95 + core * 0.5), alpha);
        }
      `,
    });
  }

  public addHalo(position: [number, number, number], radius: number): void {
    if (radius <= 0.01) return;
    const geo = new THREE.SphereGeometry(radius * 0.58, 18, 14);
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.position.set(position[0], position[1], position[2]);
    this.group.add(mesh);
    this.meshes.push(mesh);
  }

  public update(color: THREE.Color, opacity: number): void {
    this.material.uniforms.uColor.value.copy(color);
    this.material.uniforms.uOpacity.value = Math.max(0, opacity);
  }

  public dispose(): void {
    for (const m of this.meshes) {
      m.geometry.dispose();
    }
    this.meshes = [];
    this.material.dispose();
  }
}
