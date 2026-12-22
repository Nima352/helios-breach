import * as THREE from 'three';
import type { PhotoModeSettings } from '../../types/endgame';

/**
 * [P] Photo / Portfolio Showcase Mode controller:
 * Freezes world physics mid-explosion, unlocks buttery smooth Free Orbit / Pan / Zoom / Roll,
 * live FOV / Bloom / Exposure controls, and crisp high-res PNG capture download.
 */
export class PhotoShowcaseMode {
  private settings: PhotoModeSettings = {
    active: false,
    hideUi: false,
    fov: 40,
    bloomBoost: 1.15,
    exposure: 1.0,
    rollDeg: 0,
  };

  private target = new THREE.Vector3(0, 1.0, 0);
  private yaw = 0.35;
  private pitch = 0.58;
  private distance = 14;
  private savedFov = 42;
  private savedPos = new THREE.Vector3();
  private savedQuat = new THREE.Quaternion();

  private draggingLeft = false;
  private draggingRight = false;
  private lastX = 0;
  private lastY = 0;

  public getSettings(): PhotoModeSettings {
    return { ...this.settings };
  }

  public isActive(): boolean {
    return this.settings.active;
  }

  public enter(camera: THREE.PerspectiveCamera, anchor: THREE.Vector3): void {
    this.savedFov = camera.fov;
    this.savedPos.copy(camera.position);
    this.savedQuat.copy(camera.quaternion);
    this.target.copy(anchor).add(new THREE.Vector3(0, 1.0, 0));

    const offset = camera.position.clone().sub(this.target);
    this.distance = Math.max(4, Math.min(40, offset.length()));
    this.yaw = Math.atan2(offset.x, offset.z);
    const horiz = Math.hypot(offset.x, offset.z);
    this.pitch = Math.max(0.08, Math.min(1.42, Math.atan2(offset.y, horiz)));

    this.settings = {
      active: true,
      hideUi: false,
      fov: Math.round(camera.fov),
      bloomBoost: 1.12,
      exposure: 1.02,
      rollDeg: 0,
    };
  }

  public exit(camera: THREE.PerspectiveCamera): void {
    this.settings.active = false;
    this.settings.hideUi = false;
    this.draggingLeft = false;
    this.draggingRight = false;
    camera.fov = this.savedFov;
    camera.position.copy(this.savedPos);
    camera.quaternion.copy(this.savedQuat);
    camera.updateProjectionMatrix();
  }

  public updateSettings(partial: Partial<PhotoModeSettings>): PhotoModeSettings {
    this.settings = {
      ...this.settings,
      ...partial,
      fov: partial.fov !== undefined ? Math.max(22, Math.min(70, partial.fov)) : this.settings.fov,
      bloomBoost:
        partial.bloomBoost !== undefined
          ? Math.max(0, Math.min(2.0, partial.bloomBoost))
          : this.settings.bloomBoost,
      exposure:
        partial.exposure !== undefined
          ? Math.max(0.6, Math.min(1.8, partial.exposure))
          : this.settings.exposure,
      rollDeg:
        partial.rollDeg !== undefined
          ? Math.max(-25, Math.min(25, partial.rollDeg))
          : this.settings.rollDeg,
    };
    return this.getSettings();
  }

  public onPointerDown(button: number, x: number, y: number): void {
    if (!this.settings.active) return;
    this.lastX = x;
    this.lastY = y;
    if (button === 0) this.draggingLeft = true;
    if (button === 2) this.draggingRight = true;
  }

  public onPointerUp(button: number): void {
    if (button === 0) this.draggingLeft = false;
    if (button === 2) this.draggingRight = false;
  }

  public onPointerMove(x: number, y: number): void {
    if (!this.settings.active) return;
    const dx = x - this.lastX;
    const dy = y - this.lastY;
    this.lastX = x;
    this.lastY = y;

    if (this.draggingLeft) {
      this.yaw -= dx * 0.0065;
      this.pitch = Math.max(0.08, Math.min(1.48, this.pitch + dy * 0.0055));
    } else if (this.draggingRight) {
      const panScale = this.distance * 0.0018;
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);
      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      this.target.x -= rightX * dx * panScale - fwdX * dy * panScale;
      this.target.z -= rightZ * dx * panScale - fwdZ * dy * panScale;
    }
  }

  public onWheel(deltaY: number): void {
    if (!this.settings.active) return;
    this.distance = Math.max(3.2, Math.min(38, this.distance + deltaY * 0.012));
  }

  public update(dt: number, camera: THREE.PerspectiveCamera, keys: Set<string>): void {
    if (!this.settings.active) return;
    const speed = 10 * dt;
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    if (keys.has('KeyW')) {
      this.target.x += fwdX * speed;
      this.target.z += fwdZ * speed;
    }
    if (keys.has('KeyS')) {
      this.target.x -= fwdX * speed;
      this.target.z -= fwdZ * speed;
    }
    if (keys.has('KeyD')) {
      this.target.x += rightX * speed;
      this.target.z += rightZ * speed;
    }
    if (keys.has('KeyA')) {
      this.target.x -= rightX * speed;
      this.target.z -= rightZ * speed;
    }
    if (keys.has('KeyQ')) {
      this.settings.rollDeg = Math.max(-25, this.settings.rollDeg - 28 * dt);
    }
    if (keys.has('KeyE')) {
      this.settings.rollDeg = Math.min(25, this.settings.rollDeg + 28 * dt);
    }

    const horiz = Math.cos(this.pitch) * this.distance;
    const vy = Math.sin(this.pitch) * this.distance;
    camera.position.set(
      this.target.x + Math.sin(this.yaw) * horiz,
      Math.max(0.6, this.target.y + vy),
      this.target.z + Math.cos(this.yaw) * horiz,
    );
    camera.lookAt(this.target);
    if (Math.abs(this.settings.rollDeg) > 0.01) {
      camera.rotateZ(THREE.MathUtils.degToRad(this.settings.rollDeg));
    }
    if (Math.abs(camera.fov - this.settings.fov) > 0.05) {
      camera.fov = this.settings.fov;
      camera.updateProjectionMatrix();
    }
  }

  public capturePng(canvas: HTMLCanvasElement, renderNow: () => void): boolean {
    try {
      renderNow();
      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.download = `helios-breach-capture-${Date.now()}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return true;
    } catch {
      return false;
    }
  }
}
