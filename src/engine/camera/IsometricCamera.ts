import * as THREE from 'three';

const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.1);
const _desiredPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();

export class IsometricCamera {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly currentTarget = new THREE.Vector3(0, 0.8, 0);
  public readonly currentPosition = new THREE.Vector3(11, 17, 15);

  private yawIndex = 0; // Q/E 45-degree tactical rotation increments
  private currentYaw = Math.PI * 0.25; // Classic isometric diagonal framing
  private readonly pitchRad = (52 * Math.PI) / 180;
  private readonly distance = 22.5;

  private trauma = 0;
  private shakeEnabled = true;
  private currentZoom = 1.0;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(40, aspect, 0.5, 220);
    this.camera.position.copy(this.currentPosition);
    this.camera.lookAt(this.currentTarget);
  }

  public setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public setShakeEnabled(enabled: boolean): void {
    this.shakeEnabled = enabled;
    if (!enabled) this.trauma = 0;
  }

  public rotateStep(dir: -1 | 1): void {
    this.yawIndex += dir;
  }

  public getCurrentYaw(): number {
    return this.currentYaw;
  }

  public addTrauma(amount: number): void {
    if (!this.shakeEnabled) return;
    this.trauma = Math.min(1.0, this.trauma + amount);
  }

  /**
   * Projects a 3D world point to 2D viewport pixel coordinates (guarding behind-camera points).
   */
  public projectWorldToScreen(
    worldPos: THREE.Vector3,
    width: number,
    height: number,
    out: { x: number; y: number; visible: boolean },
  ): void {
    _desiredPos.copy(worldPos).project(this.camera);
    if (_desiredPos.z < -1 || _desiredPos.z > 1) {
      out.visible = false;
      return;
    }
    out.x = (_desiredPos.x * 0.5 + 0.5) * width;
    out.y = (-_desiredPos.y * 0.5 + 0.5) * height;
    out.visible = out.x >= -60 && out.x <= width + 60 && out.y >= -60 && out.y <= height + 60;
  }

  /**
   * Accurate screen-to-world ground/weapon-plane raycaster for pixel-perfect 3D cursor aiming.
   */
  public raycastAimPoint(ndcX: number, ndcY: number, out: THREE.Vector3): boolean {
    _ndc.set(ndcX, ndcY);
    _raycaster.setFromCamera(_ndc, this.camera);
    const hit = _raycaster.ray.intersectPlane(_aimPlane, out);
    return hit !== null;
  }

  /**
   * Title screen cinematic orbital camera sweeping around the smoking Drop-Pod and Operative Kael-04.
   */
  public updateTitleOrbit(dt: number, elapsedTime: number, anchorX: number, anchorZ: number): void {
    const orbitAngle = elapsedTime * 0.14 + 0.65;
    const radius = 15.8;
    const camHeight = 10.2 + Math.sin(elapsedTime * 0.32) * 0.85;

    const focusX = anchorX - 3.6;
    const focusZ = anchorZ - 2.4;

    _desiredTarget.set(focusX, 1.35, focusZ);
    _desiredPos.set(
      focusX + Math.sin(orbitAngle) * radius,
      camHeight,
      focusZ + Math.cos(orbitAngle) * radius,
    );

    const k = 1 - Math.exp(-3.5 * dt);
    this.currentTarget.lerp(_desiredTarget, k);
    this.currentPosition.lerp(_desiredPos, k);

    this.camera.position.copy(this.currentPosition);
    this.camera.lookAt(this.currentTarget);
  }

  /**
   * Gameplay critically-damped isometric follow + dynamic mouse look-ahead + Railgun zoom + trauma shake.
   */
  public updateGameplay(
    dt: number,
    elapsedTime: number,
    playerPos: THREE.Vector3,
    aimPoint: THREE.Vector3 | null,
    targetZoom = 1.0,
    bossIntro?: {
      targetX: number;
      targetY: number;
      targetZ: number;
      camOffsetX: number;
      camOffsetY: number;
      camOffsetZ: number;
      blend: number;
    } | null,
  ): void {
    const targetYaw = Math.PI * 0.25 + this.yawIndex * (Math.PI * 0.25);
    this.currentYaw = THREE.MathUtils.lerp(this.currentYaw, targetYaw, 1 - Math.exp(-9 * dt));
    this.currentZoom = THREE.MathUtils.lerp(this.currentZoom, targetZoom, 1 - Math.exp(-8 * dt));

    let lookAheadX = 0;
    let lookAheadZ = 0;
    if (aimPoint) {
      const dx = aimPoint.x - playerPos.x;
      const dz = aimPoint.z - playerPos.z;
      const len = Math.hypot(dx, dz);
      if (len > 0.2) {
        const pull = Math.min(3.1, len * 0.22);
        lookAheadX = (dx / len) * pull;
        lookAheadZ = (dz / len) * pull;
      }
    }

    _desiredTarget.set(playerPos.x + lookAheadX, 0.9, playerPos.z + lookAheadZ);

    const effDist = this.distance * this.currentZoom;
    const horizDist = Math.cos(this.pitchRad) * effDist;
    const vertDist = Math.sin(this.pitchRad) * effDist;
    _desiredPos.set(
      _desiredTarget.x + Math.sin(this.currentYaw) * horizDist,
      vertDist,
      _desiredTarget.z + Math.cos(this.currentYaw) * horizDist,
    );

    if (bossIntro && bossIntro.blend > 0.001) {
      const b = Math.min(1, Math.max(0, bossIntro.blend));
      _desiredTarget.x = THREE.MathUtils.lerp(_desiredTarget.x, bossIntro.targetX, b);
      _desiredTarget.y = THREE.MathUtils.lerp(_desiredTarget.y, bossIntro.targetY, b);
      _desiredTarget.z = THREE.MathUtils.lerp(_desiredTarget.z, bossIntro.targetZ, b);
      _desiredPos.x = THREE.MathUtils.lerp(
        _desiredPos.x,
        bossIntro.targetX + bossIntro.camOffsetX,
        b,
      );
      _desiredPos.y = THREE.MathUtils.lerp(_desiredPos.y, bossIntro.camOffsetY, b);
      _desiredPos.z = THREE.MathUtils.lerp(
        _desiredPos.z,
        bossIntro.targetZ + bossIntro.camOffsetZ,
        b,
      );
    }

    const followAlpha = 1 - Math.exp(-7.8 * dt);
    this.currentTarget.lerp(_desiredTarget, followAlpha);
    this.currentPosition.lerp(_desiredPos, followAlpha);

    this.trauma = Math.max(0, this.trauma - dt * 2.6);
    const shakeMag = this.shakeEnabled ? this.trauma * this.trauma * 0.58 : 0;
    const shakeX = shakeMag * Math.sin(elapsedTime * 57.3);
    const shakeY = shakeMag * Math.cos(elapsedTime * 49.1) * 0.7;
    const shakeZ = shakeMag * Math.sin(elapsedTime * 63.7 + 1.4);

    this.camera.position.set(
      this.currentPosition.x + shakeX,
      this.currentPosition.y + shakeY,
      this.currentPosition.z + shakeZ,
    );
    this.camera.lookAt(
      this.currentTarget.x + shakeX * 0.4,
      this.currentTarget.y,
      this.currentTarget.z + shakeZ * 0.4,
    );
  }

  /** Direct 3D camera rail pose for real-time Ending Cutscenes. */
  public setDirectCinematicPose(pos: THREE.Vector3, target: THREE.Vector3): void {
    this.currentPosition.copy(pos);
    this.currentTarget.copy(target);
    this.camera.position.copy(pos);
    this.camera.lookAt(target);
  }
}
