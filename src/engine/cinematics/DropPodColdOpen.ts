import * as THREE from 'three';
import type { DropPodIntroState } from '../../types/endgame';

export interface DropPodIntroCallbacks {
  setCameraPose: (pos: THREE.Vector3, target: THREE.Vector3) => void;
  setBloomBoost: (mult: number) => void;
  onCameraShake: (trauma: number) => void;
  onImpactExplosion: (pos: THREE.Vector3) => void;
  onSoundCue: (cue: 'reentry' | 'retro' | 'impact' | 'hatch' | 'comms') => void;
  onComplete: () => void;
}

const INTRO_DURATION = 6.5;

/**
 * Real-time 3D Orbital Drop-Pod Cold Open Cinematic (~6.5s, zero black-screen cut, [Space]/[Esc] skippable).
 * 0.0-2.2s: Atmospheric re-entry plunge with glowing orange-white trail shader
 * 2.2-3.1s: Retro-burn flare & violent crater impact with radial splash shockwave
 * 3.1-4.8s: Hatch blows outward, visor ignites, Handler Vance opening comm crackles in
 * 4.8-6.5s: Smooth camera blend directly into standard IsometricCamera gameplay angle
 */
export class DropPodColdOpen {
  private readonly scene: THREE.Scene;
  private readonly root = new THREE.Group();
  private podMesh: THREE.Group | null = null;
  private hatchMesh: THREE.Mesh | null = null;
  private trailMesh: THREE.Mesh | null = null;
  private trailMat: THREE.ShaderMaterial | null = null;
  private shockwaveMesh: THREE.Mesh | null = null;
  private shockwaveMat: THREE.MeshBasicMaterial | null = null;
  private flareLight: THREE.PointLight | null = null;

  private active = false;
  private elapsed = 0;
  private firedRetro = false;
  private firedImpact = false;
  private firedHatch = false;
  private firedComms = false;
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpTarget = new THREE.Vector3();
  private readonly impactPos = new THREE.Vector3(0, 0, -2.2);

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.root.name = 'drop_pod_cold_open';
    this.root.visible = false;
    this.scene.add(this.root);
  }

  public isActive(): boolean {
    return this.active;
  }

  public start(callbacks: DropPodIntroCallbacks, impactX = 0, impactZ = -2.2): void {
    this.clearMeshes();
    this.impactPos.set(impactX, 0, impactZ);
    this.buildTransientRig();
    this.root.visible = true;
    this.active = true;
    this.elapsed = 0;
    this.firedRetro = false;
    this.firedImpact = false;
    this.firedHatch = false;
    this.firedComms = false;
    callbacks.onSoundCue('reentry');
  }

  public skip(callbacks: DropPodIntroCallbacks): void {
    if (!this.active) return;
    this.finish(callbacks);
  }

  private buildTransientRig(): void {
    // Drop-Pod armored capsule
    const pod = new THREE.Group();
    const bodyGeo = new THREE.CylinderGeometry(0.95, 1.35, 3.1, 8);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x1e2430,
      metalness: 0.78,
      roughness: 0.38,
    });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.y = 1.55;
    pod.add(body);

    const trimGeo = new THREE.CylinderGeometry(1.02, 1.02, 0.32, 8);
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xff6a00,
      emissive: 0xff6a00,
      emissiveIntensity: 0.45,
      metalness: 0.3,
      roughness: 0.45,
    });
    const trim = new THREE.Mesh(trimGeo, trimMat);
    trim.position.y = 2.6;
    pod.add(trim);

    const hatchGeo = new THREE.BoxGeometry(1.05, 1.75, 0.16);
    const hatchMat = new THREE.MeshStandardMaterial({
      color: 0x2b3344,
      metalness: 0.72,
      roughness: 0.42,
    });
    const hatch = new THREE.Mesh(hatchGeo, hatchMat);
    hatch.position.set(0, 1.05, 1.25);
    pod.add(hatch);
    this.hatchMesh = hatch;
    this.podMesh = pod;
    this.root.add(pod);

    // Custom GLSL Atmospheric Re-Entry Trail Shader
    const trailGeo = new THREE.ConeGeometry(2.6, 22, 16, 1, true);
    trailGeo.translate(0, 11, 0);
    const trailMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uIntensity;
        varying vec2 vUv;
        void main() {
          float fade = pow(1.0 - vUv.y, 1.7);
          float pulse = 0.75 + 0.25 * sin(vUv.y * 28.0 - uTime * 36.0);
          vec3 core = vec3(1.0, 0.96, 0.85);
          vec3 outer = vec3(1.0, 0.36, 0.05);
          vec3 col = mix(outer, core, pow(fade, 1.4));
          float alpha = fade * pulse * uIntensity * 0.88;
          gl_FragColor = vec4(col * (1.2 + fade * 1.4), alpha);
        }
      `,
    });
    const trail = new THREE.Mesh(trailGeo, trailMat);
    trail.position.y = 0.2;
    pod.add(trail);
    this.trailMesh = trail;
    this.trailMat = trailMat;

    // Radial water-puddle impact shockwave ring
    const ringGeo = new THREE.RingGeometry(0.8, 1.45, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(this.impactPos.x, 0.08, this.impactPos.z);
    this.root.add(ring);
    this.shockwaveMesh = ring;
    this.shockwaveMat = ringMat;

    // Re-entry / retro-burn point light
    const light = new THREE.PointLight(0xff7a18, 6.5, 28, 1.4);
    light.position.set(this.impactPos.x, 12, this.impactPos.z);
    this.root.add(light);
    this.flareLight = light;
  }

  public update(dt: number, callbacks: DropPodIntroCallbacks): void {
    if (!this.active || !this.podMesh || !this.trailMat || !this.shockwaveMesh || !this.shockwaveMat || !this.flareLight) {
      return;
    }

    this.elapsed += Math.min(0.1, Math.max(0, dt));
    const t = this.elapsed;
    this.trailMat.uniforms.uTime.value = t;

    if (t < 2.2) {
      // Phase 1: Dramatic down-angle re-entry plunge framed across the lit Rain Deck
      const u = t / 2.2;
      const eased = Math.pow(u, 1.5);
      const height = 22 * (1 - eased) + 3.2;
      const lateralX = -10 * (1 - eased) + this.impactPos.x;
      const lateralZ = -8 * (1 - eased) + this.impactPos.z;
      this.podMesh.position.set(lateralX, height, lateralZ);
      this.podMesh.rotation.set(0.24 * (1 - u), 0, -0.26 * (1 - u));
      this.trailMat.uniforms.uIntensity.value = 1.25;
      this.flareLight.position.set(lateralX, height + 2, lateralZ);
      this.flareLight.color.setHex(0xff7a18);
      this.flareLight.intensity = 10 + u * 8;
      callbacks.setBloomBoost(1.28 + u * 0.45);

      this.tmpPos.set(this.impactPos.x + 12.5, 14.5 - u * 4.5, this.impactPos.z + 18.5);
      this.tmpTarget.set(lateralX * 0.35, Math.max(2.0, height * 0.28), lateralZ * 0.35);
      callbacks.setCameraPose(this.tmpPos, this.tmpTarget);
    } else if (t < 3.1) {
      // Phase 2: Retro-burn flare & impact slam!
      if (!this.firedRetro) {
        this.firedRetro = true;
        callbacks.onSoundCue('retro');
      }
      const u = (t - 2.2) / 0.9;
      if (u < 0.72) {
        const sub = u / 0.72;
        const h = 3.2 * (1 - sub * sub);
        this.podMesh.position.set(this.impactPos.x, h, this.impactPos.z);
        this.podMesh.rotation.set(0, 0, 0);
        this.flareLight.color.setHex(0x00e5ff);
        this.flareLight.intensity = 10 + sub * 10;
        this.flareLight.position.set(this.impactPos.x, h + 1.5, this.impactPos.z);
        this.trailMat.uniforms.uIntensity.value = 1.25;
      } else {
        if (!this.firedImpact) {
          this.firedImpact = true;
          callbacks.onSoundCue('impact');
          callbacks.onCameraShake(1.0);
          callbacks.onImpactExplosion(this.impactPos.clone().setY(0.4));
        }
        const imp = (u - 0.72) / 0.28;
        this.podMesh.position.set(this.impactPos.x, 0, this.impactPos.z);
        this.trailMat.uniforms.uIntensity.value = Math.max(0, 1 - imp * 1.4);
        this.shockwaveMesh.scale.setScalar(1 + imp * 11);
        this.shockwaveMat.opacity = (1 - imp) * 0.9;
        callbacks.setBloomBoost(2.0 - imp * 0.65);
      }

      this.tmpPos.set(this.impactPos.x + 8.5, 9.5, this.impactPos.z + 13.5);
      this.tmpTarget.set(this.impactPos.x, 1.4, this.impactPos.z);
      callbacks.setCameraPose(this.tmpPos, this.tmpTarget);
    } else if (t < 4.8) {
      // Phase 3: Hatch blows outward & Handler Vance comm
      if (!this.firedHatch) {
        this.firedHatch = true;
        callbacks.onSoundCue('hatch');
      }
      if (!this.firedComms && t >= 3.55) {
        this.firedComms = true;
        callbacks.onSoundCue('comms');
      }
      const u = (t - 3.1) / 1.7;
      this.podMesh.position.set(this.impactPos.x, 0, this.impactPos.z);
      if (this.trailMesh) this.trailMesh.visible = false;
      this.shockwaveMesh.scale.setScalar(12 + u * 6);
      this.shockwaveMat.opacity = Math.max(0, 0.35 * (1 - u));
      this.flareLight.color.setHex(0x00e5ff);
      this.flareLight.intensity = 4.5 * (1 - u * 0.45);
      callbacks.setBloomBoost(1.28 - u * 0.22);

      if (this.hatchMesh) {
        const fly = Math.min(1, u * 1.8);
        this.hatchMesh.position.set(0, 1.05 - fly * 0.85, 1.25 + fly * 2.4);
        this.hatchMesh.rotation.x = fly * 1.42;
      }

      // Dramatic low hero angle on Kael-04 emerging
      this.tmpPos.set(this.impactPos.x + 5.6 - u * 0.8, 3.8 + u * 1.4, this.impactPos.z + 8.4 + u * 1.1);
      this.tmpTarget.set(this.impactPos.x, 1.25, this.impactPos.z + 1.2);
      callbacks.setCameraPose(this.tmpPos, this.tmpTarget);
    } else if (t < INTRO_DURATION) {
      // Phase 4: Smooth handoff into standard tactical IsometricCamera angle
      const u = (t - 4.8) / (INTRO_DURATION - 4.8);
      const smooth = u * u * (3 - 2 * u);
      const startPos = new THREE.Vector3(this.impactPos.x + 4.8, 5.2, this.impactPos.z + 9.5);
      const endPos = new THREE.Vector3(this.impactPos.x + 0, 18.5, this.impactPos.z + 17.5);
      this.tmpPos.lerpVectors(startPos, endPos, smooth);
      this.tmpTarget.set(this.impactPos.x, 0.8 * (1 - smooth), this.impactPos.z + 1.2 * (1 - smooth));
      callbacks.setBloomBoost(1.06 - smooth * 0.06);
      callbacks.setCameraPose(this.tmpPos, this.tmpTarget);
      if (this.flareLight) this.flareLight.intensity = 2.0 * (1 - smooth);
    } else {
      this.finish(callbacks);
    }
  }

  private finish(callbacks: DropPodIntroCallbacks): void {
    this.active = false;
    this.root.visible = false;
    this.clearMeshes();
    callbacks.setBloomBoost(1.0);
    callbacks.onComplete();
  }

  public getStateSnapshot(): DropPodIntroState | null {
    if (!this.active) return null;
    const progress = Math.max(0, Math.min(1, this.elapsed / INTRO_DURATION));
    const phaseLabel =
      this.elapsed < 2.2
        ? 'ORBITAL RE-ENTRY // MACH 14'
        : this.elapsed < 3.1
          ? 'RETRO-BURN // IMPACT IMMINENT'
          : this.elapsed < 4.8
            ? 'DROP-POD BREACH // KAEL-04 INSERTION'
            : 'SYNCING TACTICAL OPTICS';
    return {
      active: true,
      progress,
      phaseLabel,
      canSkip: true,
    };
  }

  private clearMeshes(): void {
    while (this.root.children.length > 0) {
      const child = this.root.children.pop()!;
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      this.root.remove(child);
    }
    this.podMesh = null;
    this.hatchMesh = null;
    this.trailMesh = null;
    this.trailMat = null;
    this.shockwaveMesh = null;
    this.shockwaveMat = null;
    this.flareLight = null;
  }

  public dispose(): void {
    this.clearMeshes();
    this.scene.remove(this.root);
  }
}
