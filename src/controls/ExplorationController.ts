import * as THREE from 'three';
import { CollisionWorld } from './CollisionWorld';

export interface ExplorationSettings {
  mouseSensitivity: number; // 0.3 .. 2.0 (default 1.0)
  moveSpeedMultiplier: number; // 0.5 .. 1.8 (default 1.0)
  fov: number; // 42 .. 78 (default 52)
  headBobIntensity: number; // 0.0 .. 1.5 (default 0.55; 0 = off)
  cameraDamping: number; // 4.0 .. 18.0 (default 10.5)
}

export const DEFAULT_EXPLORATION_SETTINGS: ExplorationSettings = {
  mouseSensitivity: 1.0,
  moveSpeedMultiplier: 1.0,
  fov: 52,
  headBobIntensity: 0.55,
  cameraDamping: 10.5,
};

export interface StepEventInfo {
  surface: 'stone' | 'bridge';
  speedNorm: number;
}

/**
 * AAA Cinematic First-Person Exploration Controller:
 * - Dual look mode: smooth click-and-drag AND one-click Pointer Lock (Esc releases cleanly)
 * - Frame-rate independent exponential damping (walk 1.4 m/s, Shift 2.8 m/s, Ctrl 0.6 m/s)
 * - Eye height 1.65m with ultra-subtle configurable head-bob & smooth bridge-arch height filtering
 * - Safe window blur / visibilitychange key clearing (zero stuck keys)
 */
export class ExplorationController {
  public readonly camera: THREE.PerspectiveCamera;
  public settings: ExplorationSettings = { ...DEFAULT_EXPLORATION_SETTINGS };
  public enabled = true;
  public isPointerLocked = false;

  private readonly domElement: HTMLElement;
  private readonly collision: CollisionWorld;
  private readonly spawnFeetPos: THREE.Vector3;
  private readonly spawnLookAt: THREE.Vector3;

  private feetPos = new THREE.Vector3();
  private smoothedFeetY = 0;
  private velocity = new THREE.Vector3();

  private targetYaw = 0;
  private targetPitch = 0;
  private currentYaw = 0;
  private currentPitch = 0;

  private keys = new Set<string>();
  private isDragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

  private bobPhase = 0;
  private prevBobSin = 0;
  private onStepCallback?: (info: StepEventInfo) => void;
  private onUserInputCallback?: () => void;
  private onPointerLockChangeCallback?: (locked: boolean) => void;

  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly moveDir = new THREE.Vector3();
  private readonly targetVel = new THREE.Vector3();
  private readonly desiredPos = new THREE.Vector3();
  private readonly scratchVec = new THREE.Vector3();

  // Scenic perch & seamless auto-landing state (keeps non-walkable viewpoints exact until user presses WASD)
  private onScenicPerch = false;
  private landingActive = false;
  private landingElapsed = 0;
  private landingDuration = 0.34;
  private readonly landingStartEye = new THREE.Vector3();
  private readonly landingEndEye = new THREE.Vector3();

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    collision: CollisionWorld,
    spawnPos: [number, number, number],
    spawnLookAt: [number, number, number]
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.collision = collision;
    this.spawnFeetPos = new THREE.Vector3(...spawnPos);
    this.spawnLookAt = new THREE.Vector3(...spawnLookAt);

    this.resetToSpawn();
    this.bindEvents();
  }

  public setCallbacks(cbs: {
    onStep?: (info: StepEventInfo) => void;
    onUserInput?: () => void;
    onPointerLockChange?: (locked: boolean) => void;
  }): void {
    this.onStepCallback = cbs.onStep;
    this.onUserInputCallback = cbs.onUserInput;
    this.onPointerLockChangeCallback = cbs.onPointerLockChange;
  }

  public resetToSpawn(): void {
    this.onScenicPerch = false;
    this.landingActive = false;
    this.feetPos.copy(this.spawnFeetPos);
    const resolved = this.collision.resolveMove(this.feetPos, this.feetPos);
    this.feetPos.copy(resolved.position);
    this.smoothedFeetY = this.feetPos.y;
    this.velocity.set(0, 0, 0);

    const eye = this.scratchVec.set(this.feetPos.x, this.feetPos.y + this.collision.eyeHeight, this.feetPos.z);
    this.camera.position.copy(eye);
    this.camera.lookAt(this.spawnLookAt);
    this.syncOrientationFromCamera();
  }

  public teleportPose(eyePosition: THREE.Vector3, lookTarget: THREE.Vector3): void {
    this.velocity.set(0, 0, 0);
    this.landingActive = false;
    this.camera.position.copy(eyePosition);
    this.camera.lookAt(lookTarget);
    this.syncOrientationFromCamera();

    const candidateFeet = this.scratchVec.set(
      eyePosition.x,
      Math.max(0, eyePosition.y - this.collision.eyeHeight),
      eyePosition.z
    );
    const isNearGroundEye = Math.abs(eyePosition.y - this.collision.eyeHeight) < 0.75;
    if (isNearGroundEye && this.collision.isWalkableAt(candidateFeet)) {
      const resolved = this.collision.resolveMove(candidateFeet, candidateFeet);
      this.feetPos.copy(resolved.position);
      this.smoothedFeetY = this.feetPos.y;
      this.onScenicPerch = false;
    } else {
      // Hold exact scenic/aerial framing until user presses WASD, then smoothly land onto nearest walkable path
      this.feetPos.copy(candidateFeet);
      this.smoothedFeetY = this.feetPos.y;
      this.onScenicPerch = true;
    }
  }

  /**
   * Hands over seamlessly from Cinematic Tour or any free camera pose onto the nearest walkable path.
   */
  public syncFromCurrentCamera(smoothLand = true): void {
    this.syncOrientationFromCamera();
    this.velocity.set(0, 0, 0);
    this.onScenicPerch = false;

    const nearest = this.collision.findNearestWalkablePos(this.camera.position, this.spawnFeetPos);
    const targetEyeY = nearest.y + this.collision.eyeHeight;
    const dist = Math.hypot(
      this.camera.position.x - nearest.x,
      this.camera.position.y - targetEyeY,
      this.camera.position.z - nearest.z
    );

    this.feetPos.copy(nearest);
    this.smoothedFeetY = nearest.y;

    if (smoothLand && dist > 0.22) {
      this.landingStartEye.copy(this.camera.position);
      this.landingEndEye.set(nearest.x, targetEyeY, nearest.z);
      this.landingElapsed = 0;
      this.landingDuration = dist > 4.0 ? 0.52 : 0.34;
      this.landingActive = true;
    } else {
      this.landingActive = false;
      this.camera.position.set(nearest.x, targetEyeY, nearest.z);
    }
  }

  public syncOrientationFromCamera(): void {
    this.euler.setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.targetYaw = this.euler.y;
    this.targetPitch = THREE.MathUtils.clamp(this.euler.x, -Math.PI * 0.44, Math.PI * 0.44);
    this.currentYaw = this.targetYaw;
    this.currentPitch = this.targetPitch;
  }

  public getFeetPosition(): THREE.Vector3 {
    return this.feetPos.clone();
  }

  public togglePointerLock(): void {
    if (document.pointerLockElement === this.domElement) {
      document.exitPointerLock();
    } else {
      this.domElement.requestPointerLock?.();
    }
  }

  public exitPointerLock(): void {
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
  }

  public clearKeys(): void {
    this.keys.clear();
    this.isDragging = false;
  }

  public isMovementKeyDown(): boolean {
    return (
      this.keys.has('KeyW') ||
      this.keys.has('KeyS') ||
      this.keys.has('KeyA') ||
      this.keys.has('KeyD') ||
      this.keys.has('ArrowUp') ||
      this.keys.has('ArrowDown') ||
      this.keys.has('ArrowLeft') ||
      this.keys.has('ArrowRight')
    );
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleVisibility);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    this.domElement.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mouseup', this.handleMouseUp);
    this.domElement.addEventListener('touchstart', this.handleTouchStart, { passive: true });
    this.domElement.addEventListener('touchmove', this.handleTouchMove, { passive: false });
    this.domElement.addEventListener('touchend', this.handleTouchEnd);
    this.domElement.addEventListener('touchcancel', this.handleTouchEnd);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
      return;
    }
    this.keys.add(e.code);
    if (this.isMovementKeyDown()) {
      this.onUserInputCallback?.();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleWindowBlur = (): void => {
    this.clearKeys();
  };

  private handleVisibility = (): void => {
    if (document.hidden) this.clearKeys();
  };

  private handlePointerLockChange = (): void => {
    this.isPointerLocked = document.pointerLockElement === this.domElement;
    if (!this.isPointerLocked) {
      this.clearKeys();
    }
    this.onPointerLockChangeCallback?.(this.isPointerLocked);
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (!this.enabled || e.button !== 0) return;
    if (!this.isPointerLocked) {
      this.isDragging = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    }
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (!this.enabled) return;
    const sens = 0.0021 * this.settings.mouseSensitivity;
    if (this.isPointerLocked) {
      this.targetYaw -= e.movementX * sens;
      this.targetPitch = THREE.MathUtils.clamp(this.targetPitch - e.movementY * sens, -Math.PI * 0.44, Math.PI * 0.44);
    } else if (this.isDragging) {
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.targetYaw -= dx * sens * 1.15;
      this.targetPitch = THREE.MathUtils.clamp(this.targetPitch - dy * sens * 1.15, -Math.PI * 0.44, Math.PI * 0.44);
    }
  };

  private handleMouseUp = (): void => {
    this.isDragging = false;
  };

  private handleTouchStart = (e: TouchEvent): void => {
    if (!this.enabled || e.touches.length !== 1) return;
    this.isDragging = true;
    this.lastMouseX = e.touches[0].clientX;
    this.lastMouseY = e.touches[0].clientY;
  };

  private handleTouchMove = (e: TouchEvent): void => {
    if (!this.enabled || !this.isDragging || e.touches.length !== 1) return;
    e.preventDefault();
    const t = e.touches[0];
    const sens = 0.0026 * this.settings.mouseSensitivity;
    const dx = t.clientX - this.lastMouseX;
    const dy = t.clientY - this.lastMouseY;
    this.lastMouseX = t.clientX;
    this.lastMouseY = t.clientY;
    this.targetYaw -= dx * sens;
    this.targetPitch = THREE.MathUtils.clamp(this.targetPitch - dy * sens, -Math.PI * 0.44, Math.PI * 0.44);
  };

  private handleTouchEnd = (): void => {
    this.isDragging = false;
  };

  public update(dt: number): void {
    if (!this.enabled) return;
    const safeDt = Math.min(dt, 0.08);

    // Smooth camera rotation damping (frame-rate independent)
    const rotBlend = 1 - Math.exp(-this.settings.cameraDamping * 1.65 * safeDt);
    this.currentYaw = THREE.MathUtils.lerp(this.currentYaw, this.targetYaw, rotBlend);
    this.currentPitch = THREE.MathUtils.lerp(this.currentPitch, this.targetPitch, rotBlend);

    this.euler.set(this.currentPitch, this.currentYaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(this.euler);

    // If perched on a scenic river/aerial viewpoint, stay put for free look until user presses any movement key
    if (this.onScenicPerch) {
      if (this.isMovementKeyDown()) {
        this.syncFromCurrentCamera(true);
      } else {
        return;
      }
    }

    // Smooth quick glide from scenic perch / tour camera onto the nearest walkable stone walkway
    if (this.landingActive) {
      this.landingElapsed += safeDt;
      const tRaw = Math.min(1, this.landingElapsed / this.landingDuration);
      const t = tRaw * tRaw * (3 - 2 * tRaw);
      this.camera.position.lerpVectors(this.landingStartEye, this.landingEndEye, t);
      if (Math.abs(this.camera.fov - this.settings.fov) > 0.05) {
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, this.settings.fov, 1 - Math.exp(-8 * safeDt));
        this.camera.updateProjectionMatrix();
      }
      if (tRaw >= 1) {
        this.landingActive = false;
      }
      return;
    }

    // Determine target horizontal speed: Walk 1.4 m/s, Shift 2.8 m/s, Ctrl 0.6 m/s
    let baseSpeed = 1.4;
    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) baseSpeed = 2.8;
    else if (this.keys.has('ControlLeft') || this.keys.has('ControlRight')) baseSpeed = 0.6;
    baseSpeed *= this.settings.moveSpeedMultiplier;

    this.forward.set(-Math.sin(this.currentYaw), 0, -Math.cos(this.currentYaw));
    this.right.set(Math.cos(this.currentYaw), 0, -Math.sin(this.currentYaw));
    this.moveDir.set(0, 0, 0);

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) this.moveDir.add(this.forward);
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) this.moveDir.sub(this.forward);
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) this.moveDir.add(this.right);
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) this.moveDir.sub(this.right);

    const targetVel = this.targetVel.set(0, 0, 0);
    if (this.moveDir.lengthSq() > 0.0001) {
      this.moveDir.normalize();
      targetVel.copy(this.moveDir).multiplyScalar(baseSpeed);
    }

    // Crisp yet cinematic acceleration & deceleration without floaty skating
    const accelRate = targetVel.lengthSq() > 0.001 ? this.settings.cameraDamping : this.settings.cameraDamping * 1.35;
    const velBlend = 1 - Math.exp(-accelRate * safeDt);
    this.velocity.lerp(targetVel, velBlend);

    const desiredPos = this.desiredPos.copy(this.feetPos).addScaledVector(this.velocity, safeDt);
    let resolved = this.collision.resolveMove(this.feetPos, desiredPos);
    // Safety valve: if feet ever end up off walkable ground while player presses movement keys, recover seamlessly
    if (!resolved.grounded && this.isMovementKeyDown() && !this.collision.isWalkableAt(this.feetPos)) {
      const recovered = this.collision.findNearestWalkablePos(this.feetPos, this.spawnFeetPos);
      this.feetPos.copy(recovered);
      this.smoothedFeetY = recovered.y;
      resolved = this.collision.resolveMove(this.feetPos, desiredPos.copy(this.feetPos).addScaledVector(this.velocity, safeDt));
    }
    this.feetPos.copy(resolved.position);

    // Smooth vertical height transition over arched wooden bridges & stone steps
    const yBlend = 1 - Math.exp(-10.0 * safeDt);
    this.smoothedFeetY = THREE.MathUtils.lerp(this.smoothedFeetY, this.feetPos.y, yBlend);

    // Subtle configurable walking cadence bob (zero exaggerated sway)
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    let bobOffset = 0;
    if (horizSpeed > 0.12) {
      const cadence = 4.6 + horizSpeed * 2.1;
      this.bobPhase += safeDt * cadence;
      const curSin = Math.sin(this.bobPhase);
      // Trigger gentle footstep audio right at downward step trough
      if (this.prevBobSin >= -0.82 && curSin < -0.82) {
        this.onStepCallback?.({
          surface: resolved.surfaceType,
          speedNorm: THREE.MathUtils.clamp(horizSpeed / 2.8, 0.2, 1.0),
        });
      }
      this.prevBobSin = curSin;
      bobOffset = curSin * 0.014 * this.settings.headBobIntensity * Math.min(1, horizSpeed / 1.4);
    }

    this.camera.position.set(this.feetPos.x, this.smoothedFeetY + this.collision.eyeHeight + bobOffset, this.feetPos.z);

    // Keep exploration FOV synced smoothly
    if (Math.abs(this.camera.fov - this.settings.fov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, this.settings.fov, 1 - Math.exp(-8 * safeDt));
      this.camera.updateProjectionMatrix();
    }
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    this.domElement.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mouseup', this.handleMouseUp);
    this.domElement.removeEventListener('touchstart', this.handleTouchStart);
    this.domElement.removeEventListener('touchmove', this.handleTouchMove);
    this.domElement.removeEventListener('touchend', this.handleTouchEnd);
    this.domElement.removeEventListener('touchcancel', this.handleTouchEnd);
  }
}
