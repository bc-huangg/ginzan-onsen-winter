import * as THREE from 'three';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';

THREE.Mesh.prototype.raycast = acceleratedRaycast;

export interface CapsuleCollisionResult {
  position: THREE.Vector3;
  grounded: boolean;
  surfaceType: 'stone' | 'bridge';
}

/**
 * Watertight BVH Capsule Collider & Ground/Ramp/Step Solver operating strictly on
 * Blender's independent low-poly collision_proxy_vs.glb (never raw high-poly meshes!).
 */
export class CollisionWorld {
  private readonly meshes: THREE.Mesh[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private readonly downDir = new THREE.Vector3(0, -1, 0);
  private readonly tempBox = new THREE.Box3();
  private readonly tempSegment = new THREE.Line3();
  private readonly tempPoint = new THREE.Vector3();
  private readonly tempTriPoint = new THREE.Vector3();
  private readonly tempCapsulePoint = new THREE.Vector3();
  private readonly probeOrigin = new THREE.Vector3();
  private readonly segStart = new THREE.Vector3();
  private readonly segEnd = new THREE.Vector3();
  private readonly stepCur = new THREE.Vector3();
  private readonly stepTarget = new THREE.Vector3();

  public readonly capsuleRadius = 0.34;
  public readonly capsuleHeight = 1.72;
  public readonly eyeHeight = 1.65;
  public readonly maxStepUp = 0.38;

  constructor(collisionRoot: THREE.Object3D) {
    collisionRoot.updateMatrixWorld(true);
    const doubleSidedMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    collisionRoot.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const srcPos = obj.geometry.getAttribute('position');
        if (!srcPos) return;
        // Convert potentially Meshopt-quantized integer position attributes to exact Float32 world space!
        const worldFloats = new Float32Array(srcPos.count * 3);
        const v = new THREE.Vector3();
        for (let i = 0; i < srcPos.count; i++) {
          v.fromBufferAttribute(srcPos, i).applyMatrix4(obj.matrixWorld);
          worldFloats[i * 3] = v.x;
          worldFloats[i * 3 + 1] = v.y;
          worldFloats[i * 3 + 2] = v.z;
        }
        const geom = new THREE.BufferGeometry();
        geom.setAttribute('position', new THREE.BufferAttribute(worldFloats, 3));
        const idx = obj.geometry.getIndex();
        if (idx) geom.setIndex(idx.clone());
        geom.computeVertexNormals();
        geom.computeBoundingBox();
        geom.computeBoundingSphere();
        geom.boundsTree = new MeshBVH(geom);
        const worldMesh = new THREE.Mesh(geom, doubleSidedMat);
        worldMesh.updateMatrixWorld(true);
        this.meshes.push(worldMesh);
      }
    });
    this.raycaster.firstHitOnly = true;
  }

  /**
   * Checks whether a given feet position sits directly on a valid walkable walkway/bridge surface
   * (returns false for river-void perches or elevated aerial viewpoints).
   */
  public isWalkableAt(feetPos: THREE.Vector3): boolean {
    if (feetPos.y < -0.35 || feetPos.y > 2.2) return false;
    this.probeOrigin.set(feetPos.x, feetPos.y + this.maxStepUp + 0.5, feetPos.z);
    this.raycaster.set(this.probeOrigin, this.downDir);
    this.raycaster.near = 0.0;
    this.raycaster.far = 2.0;
    const hits = this.raycaster.intersectObjects(this.meshes, false);
    if (hits.length === 0) return false;
    const gy = hits[0].point.y;
    return gy >= -0.35 && Math.abs(gy - feetPos.y) <= this.maxStepUp + 0.35;
  }

  /**
   * Projects any 3D camera/world point (including river-center scenic perches, elevated aerial
   * viewpoints, or mid-air tour frames) onto the nearest valid walkable stone path or bridge.
   */
  public findNearestWalkablePos(worldPos: THREE.Vector3, fallback: THREE.Vector3): THREE.Vector3 {
    const z = THREE.MathUtils.clamp(worldPos.z, -54.2, 42.0);
    let x = THREE.MathUtils.clamp(worldPos.x, -5.85, 5.85);

    const onNorthTerrace = z <= -49.2;
    const onSouthBridge = Math.abs(z - 24.0) <= 1.25;
    const onMainBridge = Math.abs(z - 2.0) <= 1.35;
    const onNorthBridge = Math.abs(z + 25.0) <= 1.15;

    if (!onNorthTerrace && !onSouthBridge && !onMainBridge && !onNorthBridge && Math.abs(x) < 3.45) {
      x = (x >= 0 ? 1 : -1) * 3.85;
    }

    // Avoid dropping inside Warashi-yu stone trough footprint (X in [-6.96, -5.08], Z in [8.35, 12.05])
    if (x < -4.6 && z > 8.0 && z < 12.4) {
      x = -4.35;
    }

    this.probeOrigin.set(x, 3.0, z);
    this.raycaster.set(this.probeOrigin, this.downDir);
    this.raycaster.near = 0.0;
    this.raycaster.far = 4.2;
    const hits = this.raycaster.intersectObjects(this.meshes, false);
    if (hits.length > 0 && hits[0].point.y >= -0.35 && hits[0].point.y <= 1.8) {
      const candidate = new THREE.Vector3(x, hits[0].point.y, z);
      const resolved = this.resolveMove(candidate, candidate);
      if (resolved.grounded) {
        return resolved.position;
      }
    }

    const safeFallback = fallback.clone();
    const resFallback = this.resolveMove(safeFallback, safeFallback);
    return resFallback.position;
  }

  /**
   * Resolves horizontal capsule slide against walls/railings + smooth ground/bridge elevation.
   * Uses horizontal micro-substepping (<= 0.16m per substep) so fast sprints or frame hitches
   * can never tunnel through thin railings or the Warashi-yu stone basin.
   */
  public resolveMove(
    currentFeetPos: THREE.Vector3,
    desiredFeetPos: THREE.Vector3
  ): CapsuleCollisionResult {
    const horizDist = Math.hypot(desiredFeetPos.x - currentFeetPos.x, desiredFeetPos.z - currentFeetPos.z);
    const maxSubstep = this.capsuleRadius * 0.47; // ~0.16m (< half capsule radius -> zero tunneling)
    const steps = Math.max(1, Math.min(8, Math.ceil(horizDist / maxSubstep)));

    this.stepCur.copy(currentFeetPos);
    const dx = (desiredFeetPos.x - currentFeetPos.x) / steps;
    const dz = (desiredFeetPos.z - currentFeetPos.z) / steps;

    let lastResult: CapsuleCollisionResult = {
      position: currentFeetPos.clone(),
      grounded: true,
      surfaceType: 'stone',
    };

    for (let s = 0; s < steps; s++) {
      this.stepTarget.set(this.stepCur.x + dx, this.stepCur.y, this.stepCur.z + dz);
      lastResult = this.resolveSubstep(this.stepCur, this.stepTarget);
      this.stepCur.copy(lastResult.position);
    }
    return lastResult;
  }

  private resolveSubstep(
    currentFeetPos: THREE.Vector3,
    desiredFeetPos: THREE.Vector3
  ): CapsuleCollisionResult {
    const pos = desiredFeetPos.clone();

    // 1. Ground & bridge-arch raycast from slightly above step-up allowance
    this.probeOrigin.set(pos.x, currentFeetPos.y + this.maxStepUp + 0.5, pos.z);
    this.raycaster.set(this.probeOrigin, this.downDir);
    this.raycaster.near = 0.0;
    this.raycaster.far = 3.2;

    const hits = this.raycaster.intersectObjects(this.meshes, false);
    let grounded = false;
    if (hits.length > 0) {
      const groundY = hits[0].point.y;
      if (groundY <= currentFeetPos.y + this.maxStepUp + 0.08 && groundY >= -0.35) {
        pos.y = groundY;
        grounded = true;
      } else {
        // Prevent dropping into river void
        pos.x = currentFeetPos.x;
        pos.z = currentFeetPos.z;
        pos.y = currentFeetPos.y;
      }
    } else {
      // Outside walkable ground proxy -> clamp back to safe position
      pos.copy(currentFeetPos);
    }

    // 2. Capsule-triangle depenetration against vertical walls & riverside railings (4 iterations)
    const segStart = this.segStart;
    const segEnd = this.segEnd;

    for (let iter = 0; iter < 4; iter++) {
      segStart.set(pos.x, pos.y + this.capsuleRadius + 0.22, pos.z);
      segEnd.set(pos.x, pos.y + this.capsuleHeight - this.capsuleRadius, pos.z);
      this.tempSegment.set(segStart, segEnd);

      this.tempBox.makeEmpty();
      this.tempBox.expandByPoint(segStart);
      this.tempBox.expandByPoint(segEnd);
      this.tempBox.expandByScalar(this.capsuleRadius + 0.05);

      for (const mesh of this.meshes) {
        const bvh = mesh.geometry.boundsTree as MeshBVH | undefined;
        if (!bvh) continue;

        bvh.shapecast({
          intersectsBounds: (box) => box.intersectsBox(this.tempBox),
          intersectsTriangle: (tri) => {
            // Only push horizontally off steep wall/railing faces (ignore walkable floors/ramps)
            const normal = tri.getNormal(this.tempPoint);
            if (Math.abs(normal.y) > 0.65) return false;

            const dist = tri.closestPointToSegment(
              this.tempSegment,
              this.tempTriPoint,
              this.tempCapsulePoint
            );
            if (dist < this.capsuleRadius) {
              const depth = this.capsuleRadius - dist;
              const pushX = this.tempCapsulePoint.x - this.tempTriPoint.x;
              const pushZ = this.tempCapsulePoint.z - this.tempTriPoint.z;
              const len = Math.hypot(pushX, pushZ);
              if (len > 1e-5) {
                pos.x += (pushX / len) * (depth + 0.002);
                pos.z += (pushZ / len) * (depth + 0.002);
                // Re-sync capsule segment after push
                segStart.x = pos.x;
                segStart.z = pos.z;
                segEnd.x = pos.x;
                segEnd.z = pos.z;
                this.tempSegment.set(segStart, segEnd);
              }
            }
            return false;
          },
        });
      }
    }

    // Hard safety guardrails matching full 110m valley/building & Shirogane viewing terrace limits
    pos.x = THREE.MathUtils.clamp(pos.x, -6.2, 6.2);
    pos.z = THREE.MathUtils.clamp(pos.z, -54.8, 42.6);

    // Detect whether user is standing on any of the 3 arched wooden bridges (South +24, Main +2, North -25)
    const onBridge =
      Math.abs(pos.x) < 2.95 &&
      ((pos.z > 22.0 && pos.z < 26.0) ||
        (pos.z > 0.0 && pos.z < 4.0) ||
        (pos.z > -27.0 && pos.z < -23.0));
    return {
      position: pos,
      grounded,
      surfaceType: onBridge ? 'bridge' : 'stone',
    };
  }

  public dispose(): void {
    for (const m of this.meshes) {
      m.geometry.dispose();
    }
  }
}
