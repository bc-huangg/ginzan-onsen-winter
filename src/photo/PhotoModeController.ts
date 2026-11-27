import * as THREE from 'three';
import { type AspectRatioId, computePreviewVerticalFov } from './CaptureExporter';
import { type FilmProfileId, type PhotoOpticalParams } from '../engine/PostProcessPipeline';

export type CompositionGridId = 'none' | 'thirds' | 'center' | 'golden';
export type TimeScaleOption = 0 | 0.25 | 1;

export interface PhotoModeState {
  active: boolean;
  focalLengthMm: number; // 14 .. 135
  dofEnabled: boolean;
  focusDistance: number; // 1.0 .. 55.0 m
  apertureFStop: number; // 1.4 .. 16.0
  exposureEVOffset: number; // -2.0 .. +2.0
  whiteBalanceKelvin: number; // 2800 .. 9000
  whiteBalanceTint: number; // -1.0 .. +1.0
  filmProfile: FilmProfileId;
  filmGrain: number; // 0.0 .. 1.0
  rollDeg: number; // -45 .. +45
  grid: CompositionGridId;
  aspectRatio: AspectRatioId;
  timeScale: TimeScaleOption;
  captureResolution: 1920 | 2560 | 3840;
  supersample: 1 | 2;
  postcardFrame: boolean;
  uiHidden: boolean;
}

export const DEFAULT_PHOTO_STATE: PhotoModeState = {
  active: false,
  focalLengthMm: 35,
  dofEnabled: true,
  focusDistance: 12.0,
  apertureFStop: 2.8,
  exposureEVOffset: 0.0,
  whiteBalanceKelvin: 5600,
  whiteBalanceTint: 0.0,
  filmProfile: 'standard',
  filmGrain: 0.0,
  rollDeg: 0,
  grid: 'thirds',
  aspectRatio: '16:9',
  timeScale: 0,
  captureResolution: 3840,
  supersample: 1,
  postcardFrame: false,
  uiHidden: false,
};

/**
 * Independent Pro Virtual Photography Camera Controller:
 * - Saves & restores exploration pose cleanly on enter/exit
 * - Free-fly WASD + Q/E vertical elevation + Shift speed + Roll tilt
 * - Accurate 14-135mm full-frame FOV, Click-to-Focus raycasting, DoF, EV, Kelvin/Tint WB
 */
export class PhotoModeController {
  public state: PhotoModeState = { ...DEFAULT_PHOTO_STATE };

  private readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;
  private readonly scene: THREE.Scene;
  private readonly raycaster = new THREE.Raycaster();

  private savedPos = new THREE.Vector3();
  private savedQuat = new THREE.Quaternion();
  private savedFov = 52;

  private yaw = 0;
  private pitch = 0;
  private velocity = new THREE.Vector3();
  private keys = new Set<string>();
  private virtualForward = 0;
  private virtualRight = 0;
  private virtualUp = 0;
  private isDragging = false;
  private dragMoved = false;
  private lookTouchId: number | null = null;
  private pinchStartDist = 0;
  private pinchStartFocal = 35;
  private lastX = 0;
  private lastY = 0;

  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly moveVec = new THREE.Vector3();
  private readonly fwdVec = new THREE.Vector3();
  private readonly rightVec = new THREE.Vector3();
  private readonly focusNdc = new THREE.Vector2();
  private onStateChange?: (state: PhotoModeState) => void;
  private onFocusPick?: (clientX: number, clientY: number, distance: number) => void;

  constructor(camera: THREE.PerspectiveCamera, domElement: HTMLElement, scene: THREE.Scene) {
    this.camera = camera;
    this.domElement = domElement;
    this.scene = scene;
    this.bindEvents();
  }

  public setOnStateChange(cb: (state: PhotoModeState) => void): void {
    this.onStateChange = cb;
  }

  public setOnFocusPick(cb: (clientX: number, clientY: number, distance: number) => void): void {
    this.onFocusPick = cb;
  }

  public enter(): void {
    if (this.state.active) return;
    this.savedPos.copy(this.camera.position);
    this.savedQuat.copy(this.camera.quaternion);
    this.savedFov = this.camera.fov;

    this.state.active = true;
    this.state.rollDeg = 0;
    this.state.uiHidden = false;
    this.velocity.set(0, 0, 0);
    this.syncFromCamera();
    this.applyCameraOptics();
    this.onStateChange?.(this.state);
  }

  public exit(): { position: THREE.Vector3; quaternion: THREE.Quaternion; fov: number } {
    this.state.active = false;
    this.state.uiHidden = false;
    this.keys.clear();
    this.virtualForward = 0;
    this.virtualRight = 0;
    this.virtualUp = 0;
    this.isDragging = false;
    this.lookTouchId = null;
    this.pinchStartDist = 0;

    this.camera.position.copy(this.savedPos);
    this.camera.quaternion.copy(this.savedQuat);
    this.camera.fov = this.savedFov;
    this.camera.updateProjectionMatrix();
    this.onStateChange?.(this.state);

    return { position: this.savedPos.clone(), quaternion: this.savedQuat.clone(), fov: this.savedFov };
  }

  public setVirtualMove(forward: number, right: number): void {
    this.virtualForward = THREE.MathUtils.clamp(forward, -1, 1);
    this.virtualRight = THREE.MathUtils.clamp(right, -1, 1);
  }

  public setVirtualVertical(up: number): void {
    this.virtualUp = THREE.MathUtils.clamp(up, -1, 1);
  }

  public syncFromCamera(): void {
    this.euler.setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.yaw = this.euler.y;
    this.pitch = THREE.MathUtils.clamp(this.euler.x, -Math.PI * 0.46, Math.PI * 0.46);
    this.state.rollDeg = Math.round(THREE.MathUtils.radToDeg(this.euler.z));
  }

  public applyCameraOptics(): void {
    if (!this.state.active) return;
    const viewportAspect = this.camera.aspect || window.innerWidth / Math.max(1, window.innerHeight);
    this.camera.fov = computePreviewVerticalFov(this.state.focalLengthMm, this.state.aspectRatio, viewportAspect);
    this.camera.updateProjectionMatrix();
  }

  public getOpticalParams(): PhotoOpticalParams {
    if (!this.state.active) {
      return {
        dofEnabled: false,
        focusDistance: 12,
        apertureFStop: 8,
        focalLengthMm: 35,
        exposureEVOffset: 0,
        whiteBalanceKelvin: 5600,
        whiteBalanceTint: 0,
        filmProfile: 'standard',
        filmGrain: 0,
      };
    }
    return {
      dofEnabled: this.state.dofEnabled,
      focusDistance: this.state.focusDistance,
      apertureFStop: this.state.apertureFStop,
      focalLengthMm: this.state.focalLengthMm,
      exposureEVOffset: this.state.exposureEVOffset,
      whiteBalanceKelvin: this.state.whiteBalanceKelvin,
      whiteBalanceTint: this.state.whiteBalanceTint,
      filmProfile: this.state.filmProfile,
      filmGrain: this.state.filmGrain,
    };
  }

  public update(dt: number): void {
    if (!this.state.active) return;
    const safeDt = Math.min(dt, 0.08);

    const speed = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 6.5 : 2.6;
    const move = this.moveVec.set(0, 0, 0);
    const forward = this.fwdVec.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const right = this.rightVec.set(1, 0, 0).applyQuaternion(this.camera.quaternion);

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) move.add(forward);
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) move.sub(forward);
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) move.add(right);
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) move.sub(right);
    if (this.keys.has('KeyE')) move.y += 1;
    if (this.keys.has('KeyQ')) move.y -= 1;

    if (Math.hypot(this.virtualForward, this.virtualRight) > 0.08) {
      move.addScaledVector(forward, this.virtualForward);
      move.addScaledVector(right, this.virtualRight);
    }
    if (Math.abs(this.virtualUp) > 0.05) {
      move.y += this.virtualUp * 0.85;
    }

    if (move.lengthSq() > 0.0001) move.normalize().multiplyScalar(speed);

    const blend = 1 - Math.exp(-9.0 * safeDt);
    this.velocity.lerp(move, blend);
    this.camera.position.addScaledVector(this.velocity, safeDt);

    // Keep photo camera safely within full 110m Ginzan valley & Shirogane Gorge bounds
    this.camera.position.x = THREE.MathUtils.clamp(this.camera.position.x, -26, 26);
    this.camera.position.y = THREE.MathUtils.clamp(this.camera.position.y, -0.95, 28);
    this.camera.position.z = THREE.MathUtils.clamp(this.camera.position.z, -66, 48);

    this.euler.set(this.pitch, this.yaw, THREE.MathUtils.degToRad(this.state.rollDeg), 'YXZ');
    this.camera.quaternion.setFromEuler(this.euler);
  }

  /**
   * Click-to-Focus: raycasts into scene geometry at normalized screen click coordinates
   * and sets physical DoF focusDistance immediately.
   */
  public focusAtClientPoint(clientX: number, clientY: number): number | null {
    const rect = this.domElement.getBoundingClientRect();
    this.focusNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.focusNdc, this.camera);
    const meshes: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh && o.visible && o.name !== 'WinterNightSkyDome') {
        meshes.push(o);
      }
    });
    const hits = this.raycaster.intersectObjects(meshes, false);
    if (hits.length > 0) {
      const dist = THREE.MathUtils.clamp(hits[0].distance, 1.0, 55.0);
      this.state.focusDistance = Number(dist.toFixed(2));
      this.onStateChange?.(this.state);
      this.onFocusPick?.(clientX, clientY, this.state.focusDistance);
      return this.state.focusDistance;
    }
    return null;
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    this.domElement.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mouseup', this.handleMouseUp);
    this.domElement.addEventListener('touchstart', this.handleTouchStart, { passive: true });
    this.domElement.addEventListener('touchmove', this.handleTouchMove, { passive: false });
    this.domElement.addEventListener('touchend', this.handleTouchEnd);
    this.domElement.addEventListener('touchcancel', this.handleTouchCancel);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.state.active) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    this.keys.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.virtualForward = 0;
    this.virtualRight = 0;
    this.virtualUp = 0;
    this.isDragging = false;
    this.lookTouchId = null;
    this.pinchStartDist = 0;
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (!this.state.active || e.button !== 0) return;
    this.isDragging = true;
    this.dragMoved = false;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (!this.state.active || !this.isDragging) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    if (Math.hypot(dx, dy) > 2) this.dragMoved = true;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.yaw -= dx * 0.0024;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0024, -Math.PI * 0.46, Math.PI * 0.46);
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (!this.state.active || !this.isDragging) return;
    this.isDragging = false;
    // Clean single click (not drag) performs Click-to-Focus!
    if (!this.dragMoved && e.target === this.domElement) {
      this.focusAtClientPoint(e.clientX, e.clientY);
    }
  };

  private handleTouchStart = (e: TouchEvent): void => {
    if (!this.state.active) return;
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      this.pinchStartDist = Math.max(12, Math.hypot(dx, dy));
      this.pinchStartFocal = this.state.focalLengthMm;
      this.dragMoved = true;
      this.isDragging = false;
      this.lookTouchId = null;
      return;
    }
    if (this.lookTouchId !== null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.target === this.domElement) {
        this.lookTouchId = t.identifier;
        this.isDragging = true;
        this.dragMoved = false;
        this.lastX = t.clientX;
        this.lastY = t.clientY;
        break;
      }
    }
  };

  private handleTouchMove = (e: TouchEvent): void => {
    if (!this.state.active) return;
    if (e.touches.length === 2 && this.pinchStartDist > 0) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const ratio = Math.max(12, Math.hypot(dx, dy)) / this.pinchStartDist;
      const nextFocal = Math.round(THREE.MathUtils.clamp(this.pinchStartFocal * ratio, 14, 135));
      if (nextFocal !== this.state.focalLengthMm) {
        this.state.focalLengthMm = nextFocal;
        this.applyCameraOptics();
        this.onStateChange?.(this.state);
      }
      return;
    }
    if (!this.isDragging || this.lookTouchId === null) return;
    let t: Touch | null = null;
    for (let i = 0; i < e.touches.length; i++) {
      if (e.touches[i].identifier === this.lookTouchId) {
        t = e.touches[i];
        break;
      }
    }
    if (!t) return;
    e.preventDefault();
    const dx = t.clientX - this.lastX;
    const dy = t.clientY - this.lastY;
    if (Math.hypot(dx, dy) > 4) this.dragMoved = true;
    this.lastX = t.clientX;
    this.lastY = t.clientY;
    this.yaw -= dx * 0.0028;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0028, -Math.PI * 0.46, Math.PI * 0.46);
  };

  private handleTouchEnd = (e: TouchEvent): void => {
    if (!this.state.active) return;
    if (e.touches.length < 2) {
      this.pinchStartDist = 0;
    }
    if (this.lookTouchId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === this.lookTouchId) {
        this.lookTouchId = null;
        this.isDragging = false;
        if (!this.dragMoved && t.target === this.domElement) {
          this.focusAtClientPoint(t.clientX, t.clientY);
        }
        break;
      }
    }
  };

  private handleTouchCancel = (): void => {
    this.isDragging = false;
    this.lookTouchId = null;
    this.pinchStartDist = 0;
  };

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.domElement.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mouseup', this.handleMouseUp);
    this.domElement.removeEventListener('touchstart', this.handleTouchStart);
    this.domElement.removeEventListener('touchmove', this.handleTouchMove);
    this.domElement.removeEventListener('touchend', this.handleTouchEnd);
    this.domElement.removeEventListener('touchcancel', this.handleTouchCancel);
  }
}
