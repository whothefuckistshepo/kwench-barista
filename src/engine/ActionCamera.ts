import * as THREE from 'three';

export class ActionCamera {
  public readonly camera: THREE.PerspectiveCamera;

  private currentX = 0;
  private targetX = 0;
  private currentZoom = 0.9;
  private targetZoom = 1.24;

  private punchZoom = 0;
  private punchY = 0;
  private punchX = 0;
  private macroTimer = 0;
  private isTitleMode = true;

  // Eye-level cozy café POV (~9 degree gentle tilt looking straight across the counter)
  private readonly baseDist = 8.4;
  private readonly baseDir = new THREE.Vector3(0, 1.48, 9.8).normalize();
  private readonly lookTarget = new THREE.Vector3(0, 1.32, 0.0);

  constructor(aspect = 1.36) {
    this.camera = new THREE.PerspectiveCamera(27, aspect, 0.2, 60);
    this.applyTransform();
  }

  public setAspect(aspect: number): void {
    this.camera.aspect = Math.max(0.4, aspect);
    this.camera.updateProjectionMatrix();
  }

  public setTitleMode(active: boolean): void {
    this.isTitleMode = active;
  }

  public setTargetStationX(x: number, isSliding: boolean): void {
    this.targetX = x;
    if (this.isTitleMode) {
      this.targetZoom = 0.78;
      return;
    }
    if (this.macroTimer > 0 || isSliding) {
      this.targetZoom = 0.9;
    } else {
      this.targetZoom = 1.24;
    }
  }

  public triggerPunch(intensity = 1): void {
    this.punchZoom = Math.min(0.2, this.punchZoom + 0.1 * intensity);
    this.punchY = Math.min(0.09, this.punchY + 0.028 * intensity);
    this.punchX = (Math.random() - 0.5) * 0.03 * intensity;
  }

  public triggerMacroPullback(durationSec = 0.65): void {
    this.macroTimer = Math.max(this.macroTimer, durationSec);
  }

  public snapTo(x: number, zoom = 0.94): void {
    this.currentX = x;
    this.targetX = x;
    this.currentZoom = zoom;
    this.targetZoom = zoom;
    this.punchZoom = 0;
    this.punchY = 0;
    this.punchX = 0;
    this.applyTransform();
  }

  public update(dt: number, elapsedSec: number): void {
    if (this.macroTimer > 0) {
      this.macroTimer = Math.max(0, this.macroTimer - dt);
    }

    if (this.isTitleMode) {
      this.targetX = Math.sin(elapsedSec * 0.34) * 1.4;
      this.targetZoom = 0.78;
    }

    const posAlpha = 1 - Math.exp(-dt * 12.0);
    const zoomAlpha = 1 - Math.exp(-dt * 8.5);
    const punchDecay = Math.exp(-dt * 20.0);

    this.currentX += (this.targetX - this.currentX) * posAlpha;
    this.currentZoom += (this.targetZoom - this.currentZoom) * zoomAlpha;

    this.punchZoom *= punchDecay;
    this.punchY *= punchDecay;
    this.punchX *= punchDecay;

    this.applyTransform();
  }

  public getCurrentZoom(): number {
    return this.currentZoom + this.punchZoom;
  }

  private applyTransform(): void {
    const aspectScale =
      this.camera.aspect < 1.15
        ? Math.max(0.78, this.camera.aspect / 1.15)
        : 1.0;
    const effectiveZoom = Math.max(
      0.56,
      (this.currentZoom + this.punchZoom) * aspectScale
    );
    const dist = this.baseDist / effectiveZoom;
    const halfTan = Math.tan(THREE.MathUtils.degToRad(13.5));
    const wallMaxPan = Math.max(0, 9.45 - (dist + 2.05) * halfTan * this.camera.aspect);
    const counterMaxPan = Math.max(0, 8.8 - (dist + 0.575) * halfTan * this.camera.aspect);
    const maxPan = Math.min(wallMaxPan, counterMaxPan);
    const clampedX = Math.max(-maxPan, Math.min(maxPan, this.currentX));
    const tx = clampedX + this.punchX;
    const ty = (this.isTitleMode ? 1.46 : 1.32) + this.punchY;
    const tz = 0.0;

    this.lookTarget.set(tx, ty, tz);
    this.camera.position.set(
      tx + this.baseDir.x * dist,
      ty + this.baseDir.y * dist,
      tz + this.baseDir.z * dist
    );
    this.camera.lookAt(this.lookTarget);
  }
}
