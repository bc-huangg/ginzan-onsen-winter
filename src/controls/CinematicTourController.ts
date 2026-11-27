import * as THREE from 'three';
import { type SceneManifestTourNode, type SceneManifestViewpoint } from '../engine/AssetLoader';
import { computeResponsiveExploreFov } from '../config/qualityPresets';
import { focalLengthToVerticalFov } from '../photo/CaptureExporter';

/**
 * Smooth Catmull-Rom Cinematic Rail Tour + Curated Viewpoint Transition Manager.
 * Guarantees silky cinema-dolly motion with damped lookAt interpolation, pause/resume,
 * speed control, segment skip, and seamless instant handover to manual exploration.
 */
export class CinematicTourController {
  public active = false;
  public paused = false;
  public speed = 1.0;

  private readonly camera: THREE.PerspectiveCamera;
  private posCurve: THREE.CatmullRomCurve3 | null = null;
  private targetCurve: THREE.CatmullRomCurve3 | null = null;
  private nodeCount = 0;
  private totalDuration = 45.0;
  private progress = 0; // 0..1

  private smoothedPos = new THREE.Vector3();
  private smoothedTarget = new THREE.Vector3();

  // Single viewpoint smooth glide state
  private transitioning = false;
  private transElapsed = 0;
  private transDuration = 1.65;
  private transStartPos = new THREE.Vector3();
  private transEndPos = new THREE.Vector3();
  private transStartQuat = new THREE.Quaternion();
  private transEndQuat = new THREE.Quaternion();
  private transStartFov = 52;
  private transEndFov = 52;
  private onTransitionDone?: () => void;

  constructor(camera: THREE.PerspectiveCamera, tourNodes: SceneManifestTourNode[]) {
    this.camera = camera;
    this.loadNodes(tourNodes);
  }

  public loadNodes(nodes: SceneManifestTourNode[]): void {
    if (nodes.length < 2) return;
    this.nodeCount = nodes.length;
    this.totalDuration = nodes.reduce((acc, n) => acc + (n.duration || 6.5), 0);
    const pts = nodes.map((n) => new THREE.Vector3(...n.position));
    const tgts = nodes.map((n) => new THREE.Vector3(...n.target));
    this.posCurve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.45);
    this.targetCurve = new THREE.CatmullRomCurve3(tgts, true, 'catmullrom', 0.45);
  }

  public startTour(resetProgress = false): void {
    if (!this.posCurve || !this.targetCurve) return;
    this.transitioning = false;
    this.active = true;
    this.paused = false;
    if (resetProgress) this.progress = 0;
    this.smoothedPos.copy(this.camera.position);
    this.targetCurve.getPointAt(this.progress, this.smoothedTarget);
  }

  public stopTour(): void {
    this.active = false;
    this.paused = false;
  }

  public togglePause(): boolean {
    this.paused = !this.paused;
    return this.paused;
  }

  public stepNode(delta: number): void {
    if (this.nodeCount <= 0) return;
    const step = 1 / this.nodeCount;
    this.progress = ((this.progress + delta * step) % 1 + 1) % 1;
  }

  public getCurrentSegmentIndex(): number {
    if (this.nodeCount <= 0) return 0;
    return Math.floor(this.progress * this.nodeCount) % this.nodeCount;
  }

  public getNodeCount(): number {
    return this.nodeCount;
  }

  public isTransitioning(): boolean {
    return this.transitioning;
  }

  public cancelTransition(): void {
    this.transitioning = false;
    this.onTransitionDone = undefined;
  }

  public flyToViewpoint(vp: SceneManifestViewpoint, duration = 1.65, onDone?: () => void): void {
    this.stopTour();
    this.transitioning = true;
    this.transElapsed = 0;
    this.transDuration = Math.max(0.05, duration);
    this.transStartPos.copy(this.camera.position);
    this.transEndPos.set(...vp.position);
    this.transStartQuat.copy(this.camera.quaternion);
    this.transStartFov = this.camera.fov;
    this.transEndFov = computeResponsiveExploreFov(
      focalLengthToVerticalFov(vp.focalMm, '16:9'),
      this.camera.aspect || 1
    );

    const tmpCam = this.camera.clone();
    tmpCam.position.copy(this.transEndPos);
    tmpCam.up.set(0, 1, 0);
    tmpCam.lookAt(vp.target[0], vp.target[1], vp.target[2]);
    this.transEndQuat.copy(tmpCam.quaternion);
    this.onTransitionDone = onDone;
  }

  public snapToViewpoint(vp: SceneManifestViewpoint): void {
    this.stopTour();
    this.cancelTransition();
    this.camera.position.set(...vp.position);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(vp.target[0], vp.target[1], vp.target[2]);
    this.camera.fov = computeResponsiveExploreFov(
      focalLengthToVerticalFov(vp.focalMm, '16:9'),
      this.camera.aspect || 1
    );
    this.camera.updateProjectionMatrix();
  }

  public update(dt: number): void {
    const safeDt = Math.min(dt, 0.08);

    if (this.transitioning) {
      this.transElapsed += safeDt;
      const tRaw = Math.min(1, this.transElapsed / this.transDuration);
      // Smooth cubic-quintic ease-in-out
      const t = tRaw * tRaw * tRaw * (tRaw * (tRaw * 6 - 15) + 10);
      this.camera.position.lerpVectors(this.transStartPos, this.transEndPos, t);
      this.camera.quaternion.slerpQuaternions(this.transStartQuat, this.transEndQuat, t);
      this.camera.fov = THREE.MathUtils.lerp(this.transStartFov, this.transEndFov, t);
      this.camera.updateProjectionMatrix();
      if (tRaw >= 1) {
        this.transitioning = false;
        const done = this.onTransitionDone;
        this.onTransitionDone = undefined;
        done?.();
      }
      return;
    }

    if (!this.active || !this.posCurve || !this.targetCurve) return;

    if (!this.paused) {
      this.progress = (this.progress + (safeDt * this.speed) / this.totalDuration) % 1;
    }

    const desiredPos = this.posCurve.getPointAt(this.progress);
    const desiredTarget = this.targetCurve.getPointAt(this.progress);
    const blend = 1 - Math.exp(-3.2 * safeDt);
    this.smoothedPos.lerp(desiredPos, blend);
    this.smoothedTarget.lerp(desiredTarget, blend);

    this.camera.position.copy(this.smoothedPos);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.smoothedTarget);
  }
}
